"""公开模型目录、选择校验和本轮模型。偏好只由浏览器保存。"""

import asyncio
from contextlib import asynccontextmanager
from dataclasses import dataclass
from pathlib import Path
from typing import Annotated
from uuid import uuid4

from pydantic import AfterValidator, BaseModel, ConfigDict, Field
from pydantic_ai.models import Model

from .errors import AuthorizationRequired, ModelConnectionError
from .providers import API_KEY_PROVIDERS, PROVIDERS, chatgpt
from .providers.catalog import CatalogModel, ModelId, load_catalog, stored_model
from .storage import ModelStorage


def _registered_provider(value: str) -> str:
    if value not in PROVIDERS:
        raise ValueError("请选择受支持的模型服务")
    return value


ProviderName = Annotated[
    str, AfterValidator(_registered_provider), Field(json_schema_extra={"enum": list(PROVIDERS)})
]


class ModelSelection(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True)
    # 日志记录的是当时的选择，服务下线后历史仍可读。
    provider: str = Field(min_length=1)
    model: ModelId


class SelectionInput(ModelSelection):
    provider: ProviderName


@dataclass(frozen=True)
class TurnModel:
    """仅在本轮上下文内有效。会话只持久化 selection。"""

    selection: ModelSelection
    model: Model
    supports_images: bool | None


def _api_key_provider(name: str):
    if name not in API_KEY_PROVIDERS:
        raise ModelConnectionError("该模型服务不支持 API Key")
    return API_KEY_PROVIDERS[name]


class ModelService:
    def __init__(self, path: Path):
        self.storage = ModelStorage(path, PROVIDERS.keys())
        self.chatgpt = chatgpt.ChatGPTConnection(self.storage)

    def get_connections(self) -> dict:
        state = self.storage.read()
        result = {}
        for name, provider in PROVIDERS.items():
            config = state[name]
            result[name] = {
                "name": provider.NAME,
                "auth": provider.AUTH,
                "configured": bool(config.get("key" if provider.AUTH == "api_key" else "access_token")),
                "models": [stored_model(item) for item in config.get("models", [])],
                "needs_authorization": bool(config.get("needs_authorization")),
            }
        result[chatgpt.ID].update(account=state[chatgpt.ID].get("email", ""), usage_url=chatgpt.USAGE_URL)
        return result

    def configure_api_key(self, name: str, key: str) -> dict:
        provider = _api_key_provider(name)
        key = key.strip()
        if not key or len(key) > 4096:
            raise ModelConnectionError("请输入有效的 API Key")
        previous = self.storage.read()[name]
        models = load_catalog(provider, key)
        self.storage.update(
            name,
            previous.get("generation"),
            key=key,
            models=models,
            needs_authorization=False,
            generation=str(uuid4()),
        )
        return self.get_connections()

    def remove_api_key(self, name: str) -> dict:
        _api_key_provider(name)
        with self.storage.edit() as state:
            state[name] = {"models": [], "generation": str(uuid4())}
        return self.get_connections()

    async def refresh_catalog(self, name: str) -> dict:
        if name == chatgpt.ID:
            await self.chatgpt.refresh_catalog()
        else:
            await asyncio.to_thread(self._refresh_key_catalog, name)
        return self.get_connections()

    def _refresh_key_catalog(self, name: str):
        config = self.storage.read()[name]
        try:
            models = load_catalog(_api_key_provider(name), config.get("key", ""))
        except AuthorizationRequired:
            self.storage.update(name, config.get("generation"), needs_authorization=True)
            raise
        self.storage.update(name, config.get("generation"), models=models, needs_authorization=False)

    def _selection(self, selection: ModelSelection) -> tuple[dict, CatalogModel]:
        provider = PROVIDERS.get(selection.provider)
        if provider is None:
            raise ModelConnectionError("该模型服务已下线，请重新选择模型")
        config = self.storage.read()[provider.ID]
        if config.get("needs_authorization"):
            raise AuthorizationRequired("凭证已失效，请更新 API Key 或重新授权")
        if not config.get("key" if provider.AUTH == "api_key" else "access_token"):
            raise ModelConnectionError("该模型服务已移除，请重新连接或选择其他模型")
        for item in config.get("models", []):
            if item["id"] == selection.model:
                return config, stored_model(item)
        raise ModelConnectionError("该模型不在可用列表中，请刷新列表并重新选择")

    def validate_selection(self, selection: ModelSelection) -> CatalogModel:
        return self._selection(selection)[1]

    @asynccontextmanager
    async def for_turn(self, selection: ModelSelection | None):
        if selection is None:
            raise ModelConnectionError("请在对话输入框中选择模型")
        config, item = self._selection(selection)
        if selection.provider == chatgpt.ID:
            context = self.chatgpt.create_model(selection.model, config)
        else:
            context = _api_key_provider(selection.provider).create_model(selection.model, config["key"])
        async with context as model:
            yield TurnModel(selection, model, item["supports_images"])
