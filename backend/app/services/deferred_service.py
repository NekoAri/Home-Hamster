"""
夜间延迟对话服务

设计约定：
- 用户逐条勾选「夜间执行」的消息不入 chat_messages，先入 deferred_chat_tasks 队列；
  夜间批处理时把 content 重新喂给 chat_stream 完整链路（保存用户消息、主从派发、
  生成回复落库、记忆抽取、摘要），等价于"整条对话攒到夜里一次跑"。
- 不改主从架构、不新增子 Agent：执行体就是现成的 agent_service.chat_stream。
- 时间与开关存 app_settings.nightly_deferred：{enabled, hour, minute}，默认 23:00；
  功能可关闭（enabled=False 时定时任务不挂载，但入队接口仍可用，手动执行不受影响）。
- 每条任务独立重试：失败累加 attempts，未达上限自动回 pending，下轮继续；
  服务中途重启导致僵死的 processing 由 recover 逻辑回退。
- 结果摘要仅用于前端展示，不作为任何金额/库存数字的来源。
"""

import asyncio
import json
import logging
from datetime import datetime
from zoneinfo import ZoneInfo

from app.database import get_pool
from app.services import crud

logger = logging.getLogger(__name__)

TZ = ZoneInfo("Asia/Shanghai")

SETTINGS_KEY = "nightly_deferred"
DEFAULT_SETTINGS = {"enabled": True, "hour": 23, "minute": 0}

# 单条任务的看门狗（本地推理模型较慢，给足时间；超时按失败计一轮）
TASK_TIMEOUT_SECONDS = 600
# processing 超过该时长视为僵死（服务重启兜底）
STALE_PROCESSING_MINUTES = 10


# ============================================================
# 设置读写
# ============================================================

def normalize_settings(value: dict | None) -> dict:
    """校验并归一化夜间批处理设置，非法值回退默认"""
    s = dict(DEFAULT_SETTINGS)
    if not isinstance(value, dict):
        return s
    if isinstance(value.get("enabled"), bool):
        s["enabled"] = value["enabled"]
    try:
        h = int(value.get("hour", s["hour"]))
        m = int(value.get("minute", s["minute"]))
        if 0 <= h <= 23:
            s["hour"] = h
        if 0 <= m <= 59:
            s["minute"] = m
    except (TypeError, ValueError):
        pass
    return s


async def load_settings() -> dict:
    """读取夜间批处理设置（无记录/读取失败时用默认值）"""
    try:
        pool = await get_pool()
        async with pool.acquire() as conn:
            value = await crud.get_app_setting(conn, SETTINGS_KEY)
        return normalize_settings(value)
    except Exception as e:
        logger.error(f"读取夜间批处理设置失败，使用默认值: {e}")
        return dict(DEFAULT_SETTINGS)


async def save_settings(value: dict) -> dict:
    """保存夜间批处理设置（归一化后落库），返回实际保存的值"""
    normalized = normalize_settings(value)
    pool = await get_pool()
    async with pool.acquire() as conn:
        await crud.set_app_setting(conn, SETTINGS_KEY, normalized)
    return normalized


def next_run_text(settings: dict) -> str:
    """给前端展示的下一次执行时间文案（Asia/Shanghai）"""
    return f"今晚 {settings['hour']:02d}:{settings['minute']:02d}"


# ============================================================
# 入队 / 查询（供路由层调用）
# ============================================================

async def enqueue(session_id: str, content: str, user_id: str = "default") -> dict:
    """把一条用户消息放入夜间队列"""
    pool = await get_pool()
    async with pool.acquire() as conn:
        task = await crud.enqueue_deferred_chat(conn, session_id, content, user_id)
    logger.info(f"🌙 消息已排入夜间队列: task={task['id']} session={session_id}")
    return task


async def list_tasks(status: str | None = None, session_id: str | None = None,
                     limit: int = 100) -> list[dict]:
    pool = await get_pool()
    async with pool.acquire() as conn:
        return await crud.list_deferred_chats(conn, status, session_id, limit)


async def cancel_task(task_id: int) -> bool:
    pool = await get_pool()
    async with pool.acquire() as conn:
        return await crud.cancel_deferred_chat(conn, task_id)


async def delete_task(task_id: int) -> bool:
    pool = await get_pool()
    async with pool.acquire() as conn:
        return await crud.delete_deferred_chat(conn, task_id)


# ============================================================
# 执行体：复用 chat_stream 完整链路
# ============================================================

async def _collect_reply(session_id: str, content: str, user_id: str) -> str:
    """
    消费 chat_stream 的 SSE 帧，收集助手正文。
    chat_stream 内部已完成：落库用户消息 → 主从派发 → 落库回复 → 记忆抽取 → 摘要。
    """
    from app.services.agent_service import chat_stream

    chunks: list[str] = []
    async for frame in chat_stream(session_id, content, user_id):
        if not frame.startswith("data: "):
            continue
        data = frame[6:].strip()
        if data == "[DONE]":
            continue
        try:
            payload = json.loads(data)
        except json.JSONDecodeError:
            continue
        if isinstance(payload, dict) and isinstance(payload.get("content"), str):
            chunks.append(payload["content"])
    return "".join(chunks).strip()


async def _execute_one(task: dict) -> bool:
    """执行单条任务；返回是否成功（成功=done，失败=已登记等待重试）"""
    pool = await get_pool()
    async with pool.acquire() as conn:
        claimed = await crud.claim_deferred_chat(conn, task["id"])
    if not claimed:
        logger.info(f"跳过任务 {task['id']}：已被领取或状态已变更")
        return False

    try:
        reply = await asyncio.wait_for(
            _collect_reply(task["session_id"], task["content"], task["user_id"]),
            timeout=TASK_TIMEOUT_SECONDS,
        )
    except asyncio.TimeoutError:
        error = f"执行超时（>{TASK_TIMEOUT_SECONDS}s）"
        logger.warning(f"夜间任务 {task['id']} {error}")
    except Exception as e:
        error = f"{type(e).__name__}: {e}"
        logger.exception(f"夜间任务 {task['id']} 执行异常")
    else:
        async with pool.acquire() as conn:
            await crud.finish_deferred_chat(conn, task["id"], reply[:500] or None)
        logger.info(f"✅ 夜间任务 {task['id']} 执行完成，回复 {len(reply)} 字")
        return True

    async with pool.acquire() as conn:
        will_retry = await crud.fail_deferred_chat(conn, task["id"], error)
    logger.warning(
        f"❌ 夜间任务 {task['id']} 失败（{error}），"
        + ("下轮重试" if will_retry else "已达上限标记 failed")
    )
    return False


async def process_due(force: bool = False) -> dict:
    """
    夜间批处理入口（scheduler 调用，也可手动触发）。
    force=True 时忽略 enabled 开关；scheduler 正常调用时由调用方判断开关。

    返回 {total, succeeded, failed} 统计。
    """
    pool = await get_pool()

    # 回收服务重启遗留的僵死任务
    async with pool.acquire() as conn:
        recovered = await crud.recover_stale_deferred_chats(
            conn, STALE_PROCESSING_MINUTES
        )
    if recovered:
        logger.warning(f"♻️ 回收僵死夜间任务 {recovered} 条")

    async with pool.acquire() as conn:
        tasks = await crud.list_deferred_chats(conn, status="pending", limit=100)

    if not tasks:
        logger.info("🌙 夜间批处理：没有待执行任务")
        return {"total": 0, "succeeded": 0, "failed": 0}

    logger.info(f"🌙 夜间批处理开始：共 {len(tasks)} 条待执行")
    succeeded = 0
    failed = 0
    for task in tasks:
        if await _execute_one(task):
            succeeded += 1
        else:
            failed += 1
        # 条目之间稍作喘息，避免本地模型连续推理导致请求堆积
        await asyncio.sleep(1)

    logger.info(f"🌙 夜间批处理结束：成功 {succeeded}，失败/待重试 {failed}")
    return {"total": len(tasks), "succeeded": succeeded, "failed": failed}
