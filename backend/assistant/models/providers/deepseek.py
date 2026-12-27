"""DeepSeek API 接入，使用 Responses 协议。"""

from collections.abc import AsyncGenerator
from contextlib import asynccontextmanager
from typing import Final

from pydantic_ai.models.openai import OpenAIResponsesModel
from pydantic_ai.providers.deepseek import DeepSeekProvider

from assistant.models.requests import RESPONSES_SETTINGS

from .catalog import CatalogModel, catalog_model, request_models

ID = "deepseek"
NAME = "DeepSeek"
AUTH: Final = "api_key"

API_URL = "https://api.deepseek.com"


@asynccontextmanager
async def create_model(name: str, credential: str) -> AsyncGenerator[OpenAIResponsesModel, None]:
    async with DeepSeekProvider(api_key=credential) as provider:
        yield OpenAIResponsesModel(name, provider=provider, settings=RESPONSES_SETTINGS)


def list_models(credential: str) -> list[CatalogModel]:
    data = request_models(API_URL + "/models", credential)
    return [catalog_model(item["id"], item["id"], item.get("input_modalities")) for item in data["data"]]
