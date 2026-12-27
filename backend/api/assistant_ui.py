"""Vercel AI SDK 的输入边界、公开事件和历史展示。"""

from collections.abc import AsyncIterator, Sequence
from contextlib import aclosing
from datetime import UTC, datetime
from typing import Annotated, Final, Literal
from uuid import uuid4

from fastapi.responses import StreamingResponse
from pydantic import BaseModel, ConfigDict, Field, model_validator
from pydantic_ai.conversation_store import ConversationRecord
from pydantic_ai.exceptions import RunTimedOut, UserError
from pydantic_ai.messages import ModelMessage
from pydantic_ai.ui.vercel_ai import VercelAIAdapter, VercelAIEventStream
from pydantic_ai.ui.vercel_ai.request_types import (
    SubmitMessage,
    UIMessage,
    TextUIPart,
    FileUIPart,
)
from pydantic_ai.ui.vercel_ai.response_types import (
    BaseChunk,
    DataChunk,
    ErrorChunk,
    StartChunk,
)
from pydantic_ai.usage import RunUsage, UsageLimits

from assistant import agent
from assistant.context import PageContext, PageContextPolicy
from assistant.models import SelectionInput, TurnModel, public_model_error
from assistant.models.requests import ModelRequestPolicy
from assistant.sessions import (
    MAX_IMAGES,
    MessageImage,
    SessionMetadata,
    SessionStore,
    summary,
)

SDK_VERSION: Final = 7


class InputMetadata(BaseModel):
    model_config = ConfigDict(extra="forbid")
    page_context: PageContext | None = None
    # 前端乐观显示的时间不作为正式记录。
    created_at: str | None = None


class UserMessage(UIMessage):
    role: Literal["user"]
    id: str = Field(min_length=1, max_length=100, pattern=r"\S")
    parts: list[Annotated[TextUIPart | FileUIPart, Field(discriminator="type")]] = (
        Field(min_length=1, max_length=MAX_IMAGES + 1)
    )


class ChatRequest(SubmitMessage, extra="forbid"):
    """只开放本轮用户提交。模型选择仅用于首轮。"""

    trigger: Literal["submit-message"]
    id: str = Field(min_length=1, max_length=100, pattern=r"^[A-Za-z0-9_-]+$")
    model_selection: SelectionInput | None = None
    messages: list[UserMessage] = Field(min_length=1, max_length=1)

    @model_validator(mode="after")
    def validate_input(self):
        message = self.messages[0]
        metadata = InputMetadata.model_validate(
            {} if message.metadata is None else message.metadata
        )
        message.metadata = metadata.model_dump(mode="json")
        message.metadata["created_at"] = datetime.now(UTC).isoformat()
        if self.image_count > MAX_IMAGES or len(message.parts) - self.image_count > 1:
            raise ValueError("最多提交一段文字和三张图片")
        for part in message.parts:
            if part.provider_metadata is not None:
                raise ValueError("不接受供应商元数据")
            if isinstance(part, TextUIPart):
                if not part.text.strip() or len(part.text) > 4000:
                    raise ValueError("请输入 1–4000 字的消息")
            else:
                prefix = f"data:{part.media_type};base64,"
                if not part.url.startswith(prefix):
                    raise ValueError("只接受内联图片")
                MessageImage(data=part.url[len(prefix) :], media_type=part.media_type)
        return self

    @property
    def image_count(self):
        return sum(p.type == "file" for p in self.messages[0].parts)

    @property
    def title(self):
        text = next((p.text for p in self.messages[0].parts if p.type == "text"), "")
        return text.strip().replace("\n", " ").replace("\r", " ")[:60] or "图片对话"


class AssistantEventStream(VercelAIEventStream):
    async def on_error(self, error: Exception) -> AsyncIterator[BaseChunk]:
        # SDK 默认转发 str(error)，供应商异常可能带有凭证或请求内容。
        message = (
            "会话已变化或无法保存，请同步后重试。"
            if isinstance(error, UserError)
            else public_model_error(error)
        )
        async for event in super().on_error(RuntimeError(message)):
            yield event

    async def on_cancelled(self, cancelled):
        if isinstance(cancelled, RunTimedOut):
            yield ErrorChunk(error_text=public_model_error(cancelled))
        else:
            async for event in super().on_cancelled(cancelled):
                yield event


class AssistantAdapter(VercelAIAdapter):
    def build_event_stream(self):
        return AssistantEventStream(
            self.run_input,
            accept=self.accept,
            sdk_version=self.sdk_version,
            server_message_id=self.server_message_id,
        )


def stream_response(
    store: SessionStore,
    record: ConversationRecord | None,
    body: ChatRequest,
    model: TurnModel,
    *,
    on_complete=None,
) -> StreamingResponse:
    run_id = uuid4().hex
    body.messages[0].metadata["assistant_message_id"] = run_id
    adapter = AssistantAdapter(
        agent=agent.rhythm_agent,
        run_input=body,
        conversation_store=store.sdk,
        sdk_version=SDK_VERSION,
        server_message_id=run_id,
        allowed_file_url_schemes=frozenset(),
    )

    # Store 的用量跨轮累积。每次提交只增加本轮额度。
    usage = record.usage if record else RunUsage()
    events = adapter.run_stream(
        conversation_id=body.id,
        on_complete=on_complete,
        run_id=run_id,
        model=model.model,
        timeout=agent.RUN_TIMEOUT_SECONDS,
        usage_limits=UsageLimits(
            request_limit=10 + usage.requests,
            tool_calls_limit=8 + usage.tool_calls,
        ),
        capabilities=[
            PageContextPolicy(),
            ModelRequestPolicy(model.selection.provider, model.supports_images),
        ],
    )

    async def visible():
        async with aclosing(events):
            async for chunk in events:
                # 供应商推理、内部 metadata 和模型纠错事件不得发到浏览器。
                if (
                    chunk.type.startswith("reasoning-")
                    or chunk.type == "message-metadata"
                ):
                    continue
                if (
                    isinstance(chunk, DataChunk)
                    and chunk.type != "data-conversation-saved"
                ):
                    continue
                if isinstance(chunk, StartChunk):
                    chunk.message_metadata = {
                        "created_at": body.messages[0].metadata["created_at"]
                    }
                yield chunk

    response = adapter.streaming_response(visible())
    response.headers["X-Accel-Buffering"] = "no"
    return response


async def session_snapshot(store: SessionStore, record: ConversationRecord) -> dict:
    details = SessionMetadata.read(record)
    return {
        **details.model_dump(mode="json"),
        **summary(record),
        "head_id": record.head_id,
        "messages": ui_messages(await store.history(record)),
    }


def ui_messages(history: Sequence[ModelMessage]) -> list[dict]:
    """SDK 每个模型步骤导出一条消息，Chat 在流中则将它们合为同一条回复。"""
    messages = []
    reply_id = None
    for message in VercelAIAdapter.dump_messages(history, sdk_version=SDK_VERSION):
        metadata = message.metadata or {}
        if message.role == "user":
            # SDK 还会用 user 表示内部重试反馈。
            if "created_at" not in metadata:
                continue
            message.metadata = {
                "created_at": metadata["created_at"],
                "page_context": metadata.get("page_context"),
            }
            messages.append(message.model_dump(mode="json", by_alias=True))
            reply_id = metadata.get("assistant_message_id")
        elif message.role == "assistant" and messages:
            if messages[-1]["role"] == "user":
                messages.append(
                    dict(
                        role="assistant",
                        id=reply_id or message.id,
                        metadata={"created_at": messages[-1]["metadata"]["created_at"]},
                        parts=[],
                    )
                )
            parts = messages[-1]["parts"]
            parts.append({"type": "step-start"})
            parts.extend(
                p.model_dump(mode="json", by_alias=True)
                for p in message.parts
                if p.type != "reasoning"
            )
    return messages
