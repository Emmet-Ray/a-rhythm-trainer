"""列出已配置服务商的模型，按用户选择创建 Pydantic AI 模型。"""

import asyncio

import pydantic_ai
from openai import OpenAIError
from pydantic import AliasChoices, BaseModel, Field
from pydantic_ai import UserError
from pydantic_ai.exceptions import ModelAPIError
from pydantic_ai.models import Model
from pydantic_ai.models.openai import OpenAIChatModel
from pydantic_ai.models.openai_codex import OpenAICodexModel
from pydantic_ai.providers.deepseek import DeepSeekProvider
from pydantic_ai.providers.openai_codex import OpenAICodexProvider
from pydantic_ai.settings import ModelSettings

from settings import DeepSeekKey, read_deepseek_key, write_deepseek_key


class _ModelInfo(BaseModel):
    id: str = Field(min_length=1, validation_alias=AliasChoices("id", "slug"))
    name: str | None = Field(default=None, validation_alias=AliasChoices("name", "display_name"))
    input_modalities: list[str] = Field(default_factory=list)
    visibility: str = "list"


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
    except (OpenAIError, ModelAPIError, UserError, ValueError):
        return provider.name, None

    return provider.name, [
        {
            "id": f"{provider.name}:{entry.id}",
            "name": (entry.name or entry.id) + (" · Codex" if codex else ""),
            "supportsImages": "image" in entry.input_modalities,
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
        for name, items in await asyncio.gather(*missing):
            if items is not None:
                self._catalogs[name] = items
        return {
            "models": [model for name in self._providers for model in self._catalogs.get(name, [])],
            "providers": {name: "ready" if name in self._catalogs else "error" for name in self._providers},
            "deepSeekKeySource": self._key_source,
        }

    async def set_deepseek_key(self, key: DeepSeekKey | None):
        async with self._catalog_lock:
            write_deepseek_key(key)
            self._load_deepseek()
            self._catalogs.pop("deepseek", None)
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
