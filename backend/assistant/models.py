"""列出已配置服务商的模型，按用户选择创建 Pydantic AI 模型。"""

import asyncio

import pydantic_ai
import openai
from pydantic import AliasChoices, BaseModel, Field, field_validator
from pydantic_ai import UserError, exceptions
from pydantic_ai.models import Model, infer_model_profile
from pydantic_ai.models.openai import OpenAIChatModel
from pydantic_ai.models.openai_codex import OpenAICodexModel
from pydantic_ai.providers.deepseek import DeepSeekProvider
from pydantic_ai.providers.openai_codex import CredentialsRefreshError, OpenAICodexProvider
from pydantic_ai.settings import ModelSettings

from settings import DeepSeekKey, read_deepseek_key, write_deepseek_key


class KeyValidationError(Exception):
    def __init__(self, code: str):
        self.code = code


def model_error_code(error: Exception) -> str:
    """目录请求使用 OpenAI SDK，聊天使用 Pydantic AI。只向客户端传递固定错误码。"""
    if isinstance(error, CredentialsRefreshError):
        return "codex_refresh_failed"
    status = error.status_code if isinstance(error, (openai.APIStatusError, exceptions.ModelHTTPError)) else None
    if status == 403:
        return "model_forbidden"
    if status == 401 or isinstance(error, exceptions.ModelAuthenticationError):
        return "model_auth"
    if status == 402 or isinstance(error, exceptions.ModelQuotaExceededError) or (
        isinstance(error, openai.APIError) and "insufficient_quota" in (error.code, error.type)
    ):
        return "model_quota"
    if status == 429 or isinstance(error, exceptions.ModelRateLimitError):
        return "model_rate_limit"
    if status in (408, 504) or isinstance(error, (
        TimeoutError, openai.APITimeoutError, exceptions.ModelTimeoutError, exceptions.ModelRequestTimeout,
    )):
        return "model_timeout"
    if isinstance(error, (
        openai.APIConnectionError, openai.InternalServerError, exceptions.ModelConnectionError,
        exceptions.ModelUnavailableError, exceptions.ModelServerError,
    )):
        return "model_unavailable"
    if isinstance(error, exceptions.ModelNotFoundError):
        return "model_not_found"
    return "model_error"


class _ModelInfo(BaseModel):
    id: str = Field(min_length=1, validation_alias=AliasChoices("id", "slug"))
    name: str | None = Field(default=None, validation_alias=AliasChoices("name", "display_name"))
    input_modalities: list[str] = Field(default_factory=list)
    visibility: str = "list"
    context_window: int | None = Field(default=None, validation_alias=AliasChoices("context_window", "context_length"))

    @field_validator("context_window", mode="before")
    @classmethod
    def valid_window(cls, value):
        # 供应商未提供有效容量时仍可使用该模型。
        return value if type(value) is int and value > 0 else None


class _ModelsResponse(BaseModel):
    models: list[_ModelInfo] = Field(validation_alias=AliasChoices("data", "models"))


async def _list_provider_models(provider: DeepSeekProvider | OpenAICodexProvider):
    codex = isinstance(provider, OpenAICodexProvider)
    params = {"client_version": pydantic_ai.__version__} if codex else {}
    try:
        async with provider:
            client = provider.client.with_options(timeout=8, max_retries=0)
            data = await client.get("/models", cast_to=dict, options={"params": params})
        entries = _ModelsResponse.model_validate(data).models
    except (openai.OpenAIError, exceptions.ModelAPIError, UserError, ValueError, TimeoutError) as error:
        return provider.name, model_error_code(error), []

    return provider.name, "ready", [
        {
            "id": f"{provider.name}:{entry.id}",
            "name": (entry.name or entry.id) + (" · Codex" if codex else ""),
            "supportsImages": "image" in entry.input_modalities,
            "contextWindow": entry.context_window or infer_model_profile(f"{provider.name}:{entry.id}").get("context_window"),
        }
        for entry in entries if entry.visibility == "list"
    ]


class AssistantModels:
    def __init__(self):
        self._providers: dict[str, DeepSeekProvider | OpenAICodexProvider] = {}
        self._catalogs: dict[str, list[dict]] = {}
        self._catalog_lock = asyncio.Lock()
        self._load_deepseek()
        try:
            self._providers["openai-codex"] = OpenAICodexProvider()
        except UserError:
            pass  # 未登录 Codex，仍可使用 DeepSeek。

    def _load_deepseek(self):
        key, self._key_source = read_deepseek_key()
        if key:
            self._providers["deepseek"] = DeepSeekProvider(api_key=key)
        else:
            self._providers.pop("deepseek", None)

    async def list_models(self, *, refresh: bool = False):
        async with self._catalog_lock:
            if refresh:
                self._catalogs.clear()
            return await self._load_missing_catalogs()

    async def _load_missing_catalogs(self):
        missing = (_list_provider_models(p) for name, p in self._providers.items() if name not in self._catalogs)
        providers = dict.fromkeys(self._providers, "ready")
        for name, status, items in await asyncio.gather(*missing):
            providers[name] = status
            if status == "ready":
                self._catalogs[name] = items
        return {
            "models": [model for name in self._providers for model in self._catalogs.get(name, [])],
            "providers": providers,
            "deepSeekKeySource": self._key_source,
        }

    async def set_deepseek_key(self, key: DeepSeekKey | None):
        async with self._catalog_lock:
            if key is None:
                write_deepseek_key(None)
                self._load_deepseek()
                self._catalogs.pop("deepseek", None)
            else:
                provider = DeepSeekProvider(api_key=key.get_secret_value())
                _, status, items = await _list_provider_models(provider)
                if status != "ready":
                    raise KeyValidationError(status)
                if not items:
                    raise KeyValidationError("model_catalog_empty")
                write_deepseek_key(key)
                self._providers["deepseek"] = provider
                self._catalogs["deepseek"] = items
                self._key_source = "file"
            return await self._load_missing_catalogs()

    def get_model(self, model_id: str) -> Model | None:
        name, _, model_name = model_id.partition(":")
        provider = self._providers.get(name)
        if provider is None:
            return None
        if isinstance(provider, DeepSeekProvider):
            return OpenAIChatModel(
                model_name, provider=provider,
                settings=ModelSettings(extra_body={"thinking": {"type": "disabled"}}),
            )
        return OpenAICodexModel(model_name, provider=provider)
