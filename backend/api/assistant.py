"""节奏助手的流式对话与会话管理接口。"""

import logging
import re
import sqlite3
from collections.abc import Iterable
from datetime import UTC, datetime
from itertools import groupby
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel, ConfigDict, Field, StringConstraints, ValidationError
from pydantic_ai import AgentRunResult, Conversation, RunUsage, UserError, UserPromptPart
from pydantic_ai.conversation_store import ConversationStore
from pydantic_ai.messages import ModelMessage, ModelResponse
from pydantic_ai.ui.vercel_ai import VercelAIAdapter, VercelAIEventStream
from pydantic_ai.ui.vercel_ai.response_types import ErrorChunk, MessageMetadataChunk

from api.dependencies import DatabaseEngine, get_assistant_models, get_conversation_store
from api.http_policy import OriginCheckedRoute
from assistant.agent import create_rhythm_agent
from assistant.models import AssistantModels, KeyValidationError, model_error_code
from settings import DeepSeekSettings

router = APIRouter(prefix="/api/assistant", route_class=OriginCheckedRoute)
_rhythm_agent = create_rhythm_agent()
TITLE_LIMIT = 40


class _AssistantEventStream(VercelAIEventStream):
    async def on_error(self, error: Exception):
        # 保留 SDK 对未完成工具调用的收尾，只替换可能含密钥的异常原文。
        async for event in super().on_error(error):
            yield ErrorChunk(error_text=model_error_code(error)) if isinstance(event, ErrorChunk) else event


class _AssistantAdapter(VercelAIAdapter):
    def build_event_stream(self):
        return _AssistantEventStream(
            self.run_input, accept=self.accept, sdk_version=self.sdk_version,
            server_message_id=self.server_message_id, manage_system_prompt=self.manage_system_prompt,
        )


class RenameConversation(BaseModel):
    model_config = ConfigDict(extra="forbid")
    title: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=TITLE_LIMIT)]


class ConversationSummary(BaseModel):
    id: str
    title: str
    created_at: datetime = Field(serialization_alias="createdAt")


def _token_metadata(messages: Iterable[ModelMessage]):
    # Harness 的 result.usage 包含历史用量。流式回复和历史都只汇总本轮的模型请求。
    requests = [message.usage for message in messages if isinstance(message, ModelResponse)]
    if not requests:
        return {}
    # 工具调用可能多次传入同一段历史，上下文只看最后一次请求。
    last = requests[-1]
    metadata = {"contextTokens": last.total_tokens} if last.input_tokens else {}
    usage = RunUsage()
    cached_input: int | None = 0
    for request in requests:
        if not request.total_tokens:
            return metadata
        usage.incr(request)
        # DeepSeek 可单独上报命中数。框架的默认 0 无法区分未上报和零命中。
        hits = request.details.get("prompt_cache_hit_tokens", request.cache_read_tokens or None)
        if cached_input is not None:
            cached_input = cached_input + hits if hits is not None and 0 <= hits <= request.input_tokens else None
    tokens = {"inputTokens": usage.input_tokens, "outputTokens": usage.output_tokens}
    if cached_input is not None:
        tokens["cachedInputTokens"] = cached_input
    if usage.output_reasoning_tokens:
        tokens["reasoningTokens"] = usage.output_reasoning_tokens
    return {**metadata, "usage": tokens}


async def _initialize_conversation(
    result: AgentRunResult[str], *, conversation_store: ConversationStore, created_at: datetime,
):
    # Adapter 把首个提问放进传给 Agent 的会话，new_messages() 只包含此后生成的消息。
    question = next((
        part.content for message in result.all_messages() for part in message.parts
        if isinstance(part, UserPromptPart)
    ), "")
    if not isinstance(question, str):
        question = " ".join(item for item in question if isinstance(item, str)).strip() or "谱图击拍练习"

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


@router.get("/models")
async def list_models(refresh: bool = False, models: AssistantModels = Depends(get_assistant_models)):
    return await models.list_models(refresh=refresh)


@router.put("/models/deepseek")
async def configure_deepseek(body: DeepSeekSettings, models: AssistantModels = Depends(get_assistant_models)):
    try:
        return await models.set_deepseek_key(body.api_key)
    except KeyValidationError as error:
        raise HTTPException(400, detail={"code": error.code}) from None
    except (OSError, UnicodeError):
        raise HTTPException(503, detail={"code": "key_write_failed"}) from None


@router.post("/chat")
async def chat(
    request: Request,
    engine: DatabaseEngine,
    models: AssistantModels = Depends(get_assistant_models),
    conversation_store: ConversationStore = Depends(get_conversation_store),
):
    try:
        adapter = await _AssistantAdapter.from_request(
            request,
            agent=_rhythm_agent,
            conversation_store=conversation_store,
            allowed_file_url_schemes=frozenset(),
            sdk_version=7,
        )
    except ValidationError as error:
        raise HTTPException(422, "请求参数格式错误。") from error

    model_id = (adapter.run_input.model_extra or {}).get("model")
    if not isinstance(model_id, str) or not re.fullmatch(r"[^:\s]+:\S+", model_id):
        raise HTTPException(422, "请选择支持的模型。")
    model = models.get_model(model_id)
    if model is None:
        raise HTTPException(503, detail={"code": "model_not_configured"})

    conversation_id = adapter.conversation_id
    if not conversation_id:
        raise HTTPException(422, "缺少会话 ID。")
    # "new" 仅标识尚未保存的聊天，正式 ID 始终由 Pydantic AI 分配。
    created_at = None
    if conversation_id == "new":
        conversation_id = Conversation().conversation_id
        created_at = datetime.now(UTC)
    else:
        record = await conversation_store.read_record(conversation_id)
        if record is None or record.scope != adapter.conversation_scope:
            raise HTTPException(404, "会话不存在。")

    async def on_complete(result: AgentRunResult[str]):
        if created_at is not None:
            await _initialize_conversation(result, conversation_store=conversation_store, created_at=created_at)
        yield MessageMetadataChunk(message_metadata={"model": model_id, **_token_metadata(result.new_messages())})

    async def stream():
        async with model:
            async for event in adapter.run_stream(
                model=model, deps=engine, conversation_id=conversation_id, on_complete=on_complete,
            ):
                yield event

    return adapter.streaming_response(stream())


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
    messages = [entry.message for entry in entries]
    # 工具调用和纠错会产生多条响应，只在本轮最后一条上展示合计。
    for _, turn in groupby(messages, key=lambda message: message.run_id):
        turn_messages = list(turn)
        last = turn_messages[-1]
        if isinstance(last, ModelResponse):
            last.metadata = {**(last.metadata or {}), "model": last.model_id, **_token_metadata(turn_messages)}
    return {
        "headId": entries[-1].id,
        "messages": VercelAIAdapter.dump_messages(messages, sdk_version=7),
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
