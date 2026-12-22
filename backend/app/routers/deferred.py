"""
夜间延迟对话路由

- GET    /api/deferred/tasks        队列列表（可按 status/session_id 过滤）
- POST   /api/deferred/tasks/{id}/cancel   取消待执行任务
- DELETE /api/deferred/tasks/{id}         删除任务记录
- GET    /api/deferred/settings      读取夜间批处理设置
- PUT    /api/deferred/settings      修改设置（变更后热重载定时任务）
- POST   /api/deferred/run-now       手动触发一轮批处理（不受 enabled 限制）

提醒/批处理类功能必须可关闭：enabled=False 时定时任务不挂载。
"""

from fastapi import APIRouter, Query
from app.models import DeferredSettingsUpdate, DeferredRunResult
from app.services import deferred_service
from app.services.scheduler import reschedule_nightly_deferred

router = APIRouter(prefix="/api/deferred", tags=["夜间延迟对话"])


@router.get("/tasks")
async def list_deferred_tasks(
    status: str | None = Query(None, description="状态过滤: pending/processing/done/failed/canceled"),
    session_id: str | None = Query(None, description="按会话过滤"),
    limit: int = Query(100, ge=1, le=500),
):
    """查询延迟对话任务列表"""
    tasks = await deferred_service.list_tasks(status, session_id, limit)
    return {"tasks": tasks, "count": len(tasks)}


@router.post("/tasks/{task_id}/cancel")
async def cancel_deferred_task(task_id: int):
    """取消一条待执行任务（仅 pending 可取消）"""
    ok = await deferred_service.cancel_task(task_id)
    if not ok:
        return {"ok": False, "message": "任务不存在或状态已变更，无法取消"}
    return {"ok": True, "message": "已取消"}


@router.delete("/tasks/{task_id}")
async def delete_deferred_task(task_id: int):
    """物理删除一条任务记录"""
    ok = await deferred_service.delete_task(task_id)
    if not ok:
        return {"ok": False, "message": "任务不存在"}
    return {"ok": True, "message": "已删除"}


@router.get("/settings")
async def get_deferred_settings():
    """读取夜间批处理设置"""
    settings = await deferred_service.load_settings()
    return {**settings, "next_run_text": deferred_service.next_run_text(settings)}


@router.put("/settings")
async def update_deferred_settings(payload: DeferredSettingsUpdate):
    """保存夜间批处理设置并热重载定时任务"""
    settings = await deferred_service.save_settings(payload.model_dump())
    await reschedule_nightly_deferred()
    return {**settings, "next_run_text": deferred_service.next_run_text(settings)}


@router.post("/run-now", response_model=DeferredRunResult)
async def run_deferred_now():
    """手动触发一轮夜间批处理（调试/验收用，不受 enabled 开关影响）"""
    return await deferred_service.process_due(force=True)
