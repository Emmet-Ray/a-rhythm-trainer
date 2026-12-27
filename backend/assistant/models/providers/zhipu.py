"""智谱国内标准 API，使用 Chat Completions 协议。"""

from collections.abc import AsyncGenerator
from contextlib import asynccontextmanager
from typing import Final

from pydantic_ai.models.zai import ZaiModel
from pydantic_ai.providers.zai import ZaiProvider

from .catalog import CatalogModel, catalog_model, request_models

ID = "zhipu"
NAME = "智谱 AI"
AUTH: Final = "api_key"
API_URL = "https://open.bigmodel.cn/api/paas/v4"

# 国内 /models 目前不返回输入模态。仅补充已知型号，不能按前缀推断 Flash 的图片能力。
_IMAGE_SUPPORT = {
    "glm-4.5": False,
    "glm-4.5-air": False,
    "glm-4.6": False,
    "glm-4.7": False,
    "glm-5": False,
    "glm-5-turbo": False,
    "glm-5.1": False,
    "glm-5.2": False,
    "glm-5.3": False,
    "glm-5.3-flash": True,
    "glm-5.3-flashx": True,
    "glm-5.3-flashx-legal": True,
    "glm-5.4": True,
}


def list_models(credential: str) -> list[CatalogModel]:
    data = request_models(API_URL + "/models", credential)
    models = []
    for item in data["data"]:
        model_id = item["id"]
        model = catalog_model(model_id, model_id, item.get("input_modalities"))
        if model["supports_images"] is None:
            model["supports_images"] = _IMAGE_SUPPORT.get(model_id)
        models.append(model)
    return models


@asynccontextmanager
async def create_model(name: str, credential: str) -> AsyncGenerator[ZaiModel, None]:
    async with ZaiProvider(api_key=credential, base_url=API_URL) as provider:
        yield ZaiModel(name, provider=provider)
