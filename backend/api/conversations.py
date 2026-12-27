import logging
import sqlite3
from datetime import datetime
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, ConfigDict, Field, StringConstraints
from pydantic_ai import AgentRunResult, UserError, UserPromptPart
from pydantic_ai.conversation_store import ConversationStore
from pydantic_ai.ui.vercel_ai import VercelAIAdapter

from api.dependencies import get_conversation_store
from api.http_policy import OriginCheckedRoute

router = APIRouter(prefix="/api/conversations", route_class=OriginCheckedRoute)
TITLE_LIMIT = 40


class RenameConversation(BaseModel):
    model_config = ConfigDict(extra="forbid")
    title: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=TITLE_LIMIT)]


class ConversationSummary(BaseModel):
    id: str
    title: str
    created_at: datetime = Field(serialization_alias="createdAt")


async def initialize_conversation(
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


@router.get("")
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


@router.get("/{conversation_id}")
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


@router.patch("/{conversation_id}", status_code=204)
async def rename_conversation(
    conversation_id: str,
    body: RenameConversation,
    conversation_store: ConversationStore = Depends(get_conversation_store),
) -> None:
    try:
        await conversation_store.update(conversation_id, title=body.title)
    except UserError as error:
        raise HTTPException(404, "会话不存在。") from error


@router.delete("/{conversation_id}", status_code=204)
async def delete_conversation(
    conversation_id: str,
    conversation_store: ConversationStore = Depends(get_conversation_store),
) -> None:
    await conversation_store.delete(conversation_id)
