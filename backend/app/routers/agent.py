"""
Agent 对话路由（v3 - 全局实例 + 历史管理）

改进：
- 使用 session_id + content 替代全量 messages，避免长对话阻塞
- Agent 实例全局复用，无需每次请求重新加载配置
- 历史消息由后端管理，前端只需发送最新消息
"""

from fastapi import APIRouter
from fastapi.responses import StreamingResponse
from app.models import ChatRequest
from app.services.agent_service import chat_stream
from app.services import deferred_service

router = APIRouter(prefix="/api/agent", tags=["Agent 对话"])


def _sse(payload: dict) -> str:
    """序列化为 SSE 数据帧（与 agent_service 保持一致）"""
    import json
    return f"data: {json.dumps(payload, ensure_ascii=False)}\n\n"


@router.post("/chat")
async def agent_chat(request: ChatRequest):
    """
    Agent 对话接口（SSE 流式输出）

    v3 改进：
    - 请求体只需 session_id + content，不再传全量 messages
    - 后端从数据库加载对话历史，应用滑动窗口 + 摘要压缩
    - 使用全局缓存的 Agent provider 实例

    请求体格式：
    ```json
    {
        "session_id": "uuid-string",
        "content": "帮我记一笔，午餐花了25元",
        "user_id": "default",
        "defer_to_night": false
    }
    ```

    defer_to_night=True 时不即时调用 LLM：消息入夜间队列，服务端立即回一条
    「已排队」提示（仍走 SSE 通道），夜间批处理再执行整条对话链路。

    响应格式：SSE 流，每条消息格式为 `data: {"content": "token"}\\n\\n`
    """
    headers = {
        "Cache-Control": "no-cache",
        "Connection": "keep-alive",
        "X-Accel-Buffering": "no",
    }

    if request.defer_to_night:
        # 勾选夜间执行：只入队，不落 chat_messages、不调 LLM。
        # 到点批处理时会把 content 喂给 chat_stream 完整执行并落库。
        task = await deferred_service.enqueue(
            request.session_id, request.content, request.user_id
        )
        settings = await deferred_service.load_settings()
        when = deferred_service.next_run_text(settings)
        queued_msg = (
            f"🌙 收到，已把这条消息排到夜间队列（{when}统一处理）。"
            f"今晚处理完，你明天来翻这个会话就能看到结果。"
        )

        async def queued_stream():
            yield _sse({"content": queued_msg, "queued": True, "task_id": task["id"]})
            yield "data: [DONE]\n\n"

        return StreamingResponse(queued_stream(), media_type="text/event-stream",
                                 headers=headers)

    return StreamingResponse(
        chat_stream(request.session_id, request.content, request.user_id),
        media_type="text/event-stream",
        headers=headers,
    )
