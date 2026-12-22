"""
夜间延迟对话服务的离线单元测试（不依赖真实 DB）。
验证：
1. 设置归一化（默认/非法值回退/正常值保留）
2. crud 队列操作的 SQL 参数与状态流转（mock asyncpg.Connection）
3. process_due 的领取→执行→完成/失败重试编排（mock get_pool / chat_stream）
"""

import asyncio
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.services import deferred_service
from app.services import crud


# ---------------- 1. 设置归一化 ----------------
def test_settings_normalize():
    assert deferred_service.normalize_settings(None) == {"enabled": True, "hour": 23, "minute": 0}
    assert deferred_service.normalize_settings({"enabled": False, "hour": 2, "minute": 30}) == {
        "enabled": False, "hour": 2, "minute": 30
    }
    bad = deferred_service.normalize_settings({"enabled": "yes", "hour": 99, "minute": -5})
    assert bad == {"enabled": True, "hour": 23, "minute": 0}, bad
    print("✅ 1. 夜间设置归一化（默认/合法/非法回退）正常")


# ---------------- mock conn ----------------
class FakeResult(str):
    @property
    def ok(self):
        return True


class FakeConn:
    """记录 SQL 调用，返回可控结果"""
    def __init__(self):
        self.calls = []
        self.fetchrow_result = None
        self.execute_result = "UPDATE 1"

    async def execute(self, sql, *args):
        self.calls.append(("execute", " ".join(sql.split()), args))
        return FakeResult(self.execute_result)

    async def fetchrow(self, sql, *args):
        self.calls.append(("fetchrow", " ".join(sql.split()), args))
        return self.fetchrow_result

    async def fetch(self, sql, *args):
        self.calls.append(("fetch", " ".join(sql.split()), args))
        return []


class FakeAcquire:
    def __init__(self, conn):
        self.conn = conn
    async def __aenter__(self):
        return self.conn
    async def __aexit__(self, *a):
        return False


class FakePool:
    def __init__(self, conn):
        self.conn = conn
    def acquire(self):
        return FakeAcquire(self.conn)


# ---------------- 2. crud SQL 与状态流转 ----------------
async def test_crud_queue():
    conn = FakeConn()
    conn.fetchrow_result = {
        "id": 7, "session_id": "s1", "user_id": "default", "content": "记一笔25元",
        "status": "pending", "attempts": 0, "max_attempts": 3, "last_error": None,
        "result_preview": None, "created_at": None, "updated_at": None, "processed_at": None,
    }
    task = await crud.enqueue_deferred_chat(conn, "s1", "记一笔25元")
    assert task["id"] == 7 and task["content"] == "记一笔25元"
    assert "INSERT INTO deferred_chat_tasks" in conn.calls[-1][1]

    conn.execute_result = "UPDATE 1"
    assert await crud.claim_deferred_chat(conn, 7) is True
    assert "status = 'processing'" in conn.calls[-1][1]

    await crud.finish_deferred_chat(conn, 7, "已记好")
    assert "status = 'done'" in conn.calls[-1][1]

    # 失败：未满上限回 pending，达到上限置 failed
    conn.fetchrow_result = {"status": "pending", "attempts": 1, "max_attempts": 3}
    assert await crud.fail_deferred_chat(conn, 7, "boom") is True
    assert "'failed' ELSE 'pending'" in conn.calls[-1][1]
    conn.fetchrow_result = {"status": "failed", "attempts": 3, "max_attempts": 3}
    assert await crud.fail_deferred_chat(conn, 7, "boom") is False

    assert await crud.cancel_deferred_chat(conn, 7) is True
    assert "status = 'canceled'" in conn.calls[-1][1]
    print("✅ 2. 队列 crud SQL 与状态流转（入队/领取/完成/失败重试/取消）正常")


# ---------------- 3. process_due 编排（mock 全链路） ----------------
async def test_process_due_orchestration():
    conn = FakeConn()

    # 让 list_deferred_chats 返回一条任务（直接 patch crud）
    task = {
        "id": 7, "session_id": "s1", "user_id": "default", "content": "记一笔25元",
        "status": "pending", "attempts": 0, "max_attempts": 3,
    }
    orig_list = crud.list_deferred_chats
    orig_claim = crud.claim_deferred_chat
    orig_finish = crud.finish_deferred_chat

    async def fake_list(c, status=None, session_id=None, limit=100):
        return [task] if status == "pending" else []
    async def fake_claim(c, tid):
        return True
    finished = []
    async def fake_finish(c, tid, preview=None):
        finished.append((tid, preview))
    crud.list_deferred_chats = fake_list
    crud.claim_deferred_chat = fake_claim
    crud.finish_deferred_chat = fake_finish

    # mock get_pool：所有 acquire 都返回同一个 conn
    async def fake_get_pool():
        return FakePool(conn)
    orig_get_pool = deferred_service.get_pool
    deferred_service.get_pool = fake_get_pool

    # mock chat_stream：产出两帧正文 + DONE
    async def fake_collect(sid, content, uid):
        return "已记好:午餐25元"
    orig_collect = deferred_service._collect_reply
    deferred_service._collect_reply = fake_collect

    # 压缩任务间 sleep
    orig_sleep = asyncio.sleep
    async def fake_sleep(_):
        return None
    asyncio.sleep = fake_sleep

    try:
        result = await deferred_service.process_due()
    finally:
        crud.list_deferred_chats = orig_list
        crud.claim_deferred_chat = orig_claim
        crud.finish_deferred_chat = orig_finish
        deferred_service.get_pool = orig_get_pool
        deferred_service._collect_reply = orig_collect
        asyncio.sleep = orig_sleep

    assert result == {"total": 1, "succeeded": 1, "failed": 0}, result
    assert finished == [(7, "已记好:午餐25元")], finished
    print("✅ 3. process_due 编排（领取→执行→完成）正常")


async def main():
    test_settings_normalize()
    await test_crud_queue()
    await test_process_due_orchestration()
    print("\n🎉 夜间延迟对话离线测试全部通过")


if __name__ == "__main__":
    asyncio.run(main())
