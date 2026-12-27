import os
from datetime import UTC, datetime
from functools import partial
from typing import Annotated

from fastapi import APIRouter, Body, Depends, HTTPException, Request
from pydantic_ai import Agent, Conversation
from pydantic_ai.conversation_store import ConversationStore
from pydantic_ai.settings import ModelSettings
from pydantic_ai.ui.vercel_ai import VercelAIAdapter

from api.conversations import initialize_conversation
from api.dependencies import get_conversation_store
from api.http_policy import OriginCheckedRoute

router = APIRouter(route_class=OriginCheckedRoute)
_rhythm_agent = Agent(
    "deepseek:deepseek-flash",
    defer_model_check=True,
    # DeepSeek 的 Chat Completions 用 thinking.type 关闭思考，避免产生非文本历史。
    model_settings=ModelSettings(extra_body={"thinking": {"type": "disabled"}}),
    instructions="你是节奏训练助手。用简明的纯文本解释节奏，给出可以跟着数拍或拍手的具体例子。",
)


def get_rhythm_agent() -> Agent:
    if not os.getenv("DEEPSEEK_API_KEY", "").strip():
        raise HTTPException(503, detail={
            "code": "model_not_configured",
            "message": "请在后端配置 DEEPSEEK_API_KEY 后重启服务。",
        })
    return _rhythm_agent


@router.post("/api/chat")
async def chat(
    request: Request,
    conversation_id: Annotated[str, Body(alias="id", embed=True, min_length=1)],
    rhythm_agent: Agent = Depends(get_rhythm_agent),
    conversation_store: ConversationStore = Depends(get_conversation_store),
):
    # "new" 仅标识尚未保存的聊天，正式 ID 始终由 Pydantic AI 分配。
    on_complete = None
    if conversation_id == "new":
        conversation_id = Conversation().conversation_id
        on_complete = partial(
            initialize_conversation, conversation_store=conversation_store, created_at=datetime.now(UTC)
        )
    elif await conversation_store.read_record(conversation_id) is None:
        raise HTTPException(404, "会话不存在。")

    return await VercelAIAdapter.dispatch_request(
        request,
        agent=rhythm_agent,
        conversation_store=conversation_store,
        conversation_id=conversation_id,
        on_complete=on_complete,
        sdk_version=7,
    )
