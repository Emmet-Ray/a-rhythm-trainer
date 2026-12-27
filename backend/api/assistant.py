"""节奏助手的流式对话与会话管理接口。"""

import logging
import os
import sqlite3
from datetime import UTC, datetime
from functools import partial
from typing import Annotated

from fastapi import APIRouter, Body, Depends, HTTPException, Request
from pydantic import BaseModel, ConfigDict, Field, StringConstraints
from pydantic_ai import Agent, AgentRunResult, Conversation, UserError, UserPromptPart
from pydantic_ai.conversation_store import ConversationStore
from pydantic_ai.ui.vercel_ai import VercelAIAdapter

from api.dependencies import DatabaseEngine, get_conversation_store
from api.http_policy import OriginCheckedRoute
from assistant import create_rhythm_agent

router = APIRouter(prefix="/api/assistant", route_class=OriginCheckedRoute)
_rhythm_agent = create_rhythm_agent()
TITLE_LIMIT = 40


class RenameConversation(BaseModel):
    model_config = ConfigDict(extra="forbid")
    title: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=TITLE_LIMIT)]


class ConversationSummary(BaseModel):
    id: str
    title: str
    created_at: datetime = Field(serialization_alias="createdAt")


async def _initialize_conversation(
    result: AgentRunResult[str], *, conversation_store: ConversationStore, created_at: datetime,
):
    question = next((
        part.content for message in result.all_messages() for part in message.parts
        if isinstance(part, UserPromptPart) and isinstance(part.content, str)
    ), "")
    # 此时 Adapter 已提交首轮问答，标题写入失败不应让客户端重发。
    try:
        await conversation_store.update(
            result.conversation_id,
            title=" ".join(question.split())[:TITLE_LIMIT] or "新对话",
            metadata={"created_at": created_at.isoformat()},
            expected_title=None,
        )
    except (UserError, sqlite3.Error):
        logging.exception("设置会话标题和创建时间失败")


def get_rhythm_agent() -> Agent:
    if not os.getenv("DEEPSEEK_API_KEY", "").strip():
        raise HTTPException(503, detail={
            "code": "model_not_configured",
            "message": "请在后端配置 DEEPSEEK_API_KEY 后重启服务。",
        })
    return _rhythm_agent


@router.post("/chat")
async def chat(
    request: Request,
    engine: DatabaseEngine,
    conversation_id: Annotated[str, Body(alias="id", embed=True, min_length=1)],
    rhythm_agent: Agent = Depends(get_rhythm_agent),
    conversation_store: ConversationStore = Depends(get_conversation_store),
):
    # "new" 仅标识尚未保存的聊天，正式 ID 始终由 Pydantic AI 分配。
    on_complete = None
    if conversation_id == "new":
        conversation_id = Conversation().conversation_id
        on_complete = partial(
            _initialize_conversation, conversation_store=conversation_store, created_at=datetime.now(UTC)
        )
    elif await conversation_store.read_record(conversation_id) is None:
        raise HTTPException(404, "会话不存在。")

    return await VercelAIAdapter.dispatch_request(
        request,
        agent=rhythm_agent,
        deps=engine,
        conversation_store=conversation_store,
        conversation_id=conversation_id,
        on_complete=on_complete,
        sdk_version=7,
    )


@router.get("/conversations")
async def list_conversations(
    conversation_store: ConversationStore = Depends(get_conversation_store),
) -> list[ConversationSummary]:
    # 首轮落库到写入标题之间，列表请求可能读到尚未初始化的记录。
    summaries = [
        ConversationSummary(id=record.conversation_id, title=record.title, created_at=record.metadata["created_at"])
        for record in await conversation_store.list_conversations()
        if record.title and record.metadata
    ]
    return sorted(summaries, key=lambda summary: summary.created_at, reverse=True)


@router.get("/conversations/{conversation_id}")
async def get_conversation(
    conversation_id: str,
    conversation_store: ConversationStore = Depends(get_conversation_store),
):
    entries = await conversation_store.load_entries(conversation_id)
    if not entries:
        raise HTTPException(404, "会话不存在。")
    return {
        "headId": entries[-1].id,
        "messages": VercelAIAdapter.dump_messages([entry.message for entry in entries], sdk_version=7),
    }


@router.patch("/conversations/{conversation_id}", status_code=204)
async def rename_conversation(
    conversation_id: str,
    body: RenameConversation,
    conversation_store: ConversationStore = Depends(get_conversation_store),
) -> None:
    try:
        await conversation_store.update(conversation_id, title=body.title)
    except UserError as error:
        raise HTTPException(404, "会话不存在。") from error


@router.delete("/conversations/{conversation_id}", status_code=204)
async def delete_conversation(
    conversation_id: str,
    conversation_store: ConversationStore = Depends(get_conversation_store),
) -> None:
    await conversation_store.delete(conversation_id)
