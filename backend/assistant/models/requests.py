"""模型请求的历史投影和工具执行前的响应检查。"""

from dataclasses import dataclass, replace

from pydantic_ai import BinaryContent, ModelRequestContext, RunContext
from pydantic_ai.capabilities import AbstractCapability
from pydantic_ai.exceptions import UnexpectedModelBehavior
from pydantic_ai.messages import (
    ModelMessage,
    UserPromptPart,
    ModelResponse,
    ThinkingPart,
)
from pydantic_ai.models.openai import OpenAIChatModel, OpenAIResponsesModelSettings

from .errors import ModelConnectionError, ModelOutputLimitReached

RESPONSES_SETTINGS = OpenAIResponsesModelSettings(
    openai_store=False, openai_send_reasoning_ids=True
)
PROVIDER_ID_KEY = "rhythm_trainer_provider"


def has_images(message: ModelMessage) -> bool:
    return any(
        isinstance(item, BinaryContent)
        for part in message.parts
        if isinstance(part, UserPromptPart) and not isinstance(part.content, str)
        for item in part.content
    )


@dataclass
class ModelRequestPolicy(AbstractCapability):
    provider: str
    supports_images: bool | None = None

    async def before_model_request(
        self, ctx: RunContext, request_context: ModelRequestContext
    ) -> ModelRequestContext:
        if self.supports_images is False and any(
            map(has_images, request_context.messages)
        ):
            raise ModelConnectionError("此对话包含图片，请选择支持图片的模型")
        # Chat Completions 的 SDK 默认会把缺少结束信号的 EOF 补成 stop。
        if isinstance(request_context.model, OpenAIChatModel):
            request_context.model.profile[
                "openai_chat_streaming_requires_finish_reason"
            ] = True
        # 请求列表独立，内层消息可能与正式历史共享。仅替换本次请求中的消息。
        for index, message in enumerate(request_context.messages):
            if (
                isinstance(message, ModelResponse)
                and (message.metadata or {}).get(PROVIDER_ID_KEY) != self.provider
            ):
                parts = [
                    part for part in message.parts if not isinstance(part, ThinkingPart)
                ]
                if len(parts) != len(message.parts):
                    request_context.messages[index] = replace(message, parts=parts)
        return request_context

    async def after_model_request(
        self,
        ctx: RunContext,
        *,
        request_context: ModelRequestContext,
        response: ModelResponse,
    ) -> ModelResponse:
        if response.finish_reason == "length":
            raise ModelOutputLimitReached("Model output limit reached")
        # 流在完整参数后断开时 SDK 也可能标为 complete，必须收到明确的结束信号。
        if response.state != "complete" or response.finish_reason not in (
            "stop",
            "tool_call",
        ):
            raise UnexpectedModelBehavior("模型连接提前结束或回答未完成，请重试。")
        # 多个服务可以共用同一 SDK provider。metadata 随历史持久化，不进入模型输入。
        return replace(
            response,
            metadata={**(response.metadata or {}), PROVIDER_ID_KEY: self.provider},
        )
