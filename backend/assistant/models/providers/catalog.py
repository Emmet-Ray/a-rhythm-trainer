"""服务商转换远端字段，所有目录在写入前遵循同一套约束。"""

from __future__ import annotations

from typing import Annotated, TypedDict

import httpx2 as httpx
from pydantic import Field, TypeAdapter

from ..errors import AuthorizationRequired, ModelConnectionError

ModelId = Annotated[str, Field(min_length=1, max_length=200, pattern=r"\S")]


class CatalogModel(TypedDict):
    id: ModelId
    name: Annotated[str, Field(min_length=1, pattern=r"\S")]
    supports_images: bool | None


_catalog = TypeAdapter(list[CatalogModel])


def request_models(url: str, credential: str) -> dict:
    response = httpx.get(url, headers={"Authorization": f"Bearer {credential}"}, timeout=30)
    if response.status_code == 401:
        raise AuthorizationRequired("模型凭证已失效，请更新 API Key 或重新授权")
    response.raise_for_status()
    return response.json()


def load_catalog(provider, credential: str) -> list[CatalogModel]:
    if not credential:
        raise ModelConnectionError(f"请先连接 {provider.NAME}")
    try:
        return validate_catalog(provider.list_models(credential))
    except ModelConnectionError:
        raise
    except (httpx.HTTPError, ValueError, KeyError, TypeError, AttributeError) as error:
        raise ModelConnectionError("无法获取模型列表，请检查凭证和网络后重试") from error


def validate_catalog(items: list[CatalogModel]) -> list[CatalogModel]:
    models = _catalog.validate_python(items, strict=True)
    if not models:
        raise ModelConnectionError("当前连接没有可用模型")
    return models


def stored_model(item: dict) -> CatalogModel:
    """旧目录可能没有名称和图片能力，只公开约定的字段。"""
    images = item.get("supports_images")
    return {
        "id": item["id"],
        "name": item.get("name") or item["id"],
        "supports_images": images if isinstance(images, bool) else None,
    }


def catalog_model(model_id: str, name: str, modalities: object) -> CatalogModel:
    return {"id": model_id, "name": name, "supports_images": _image_input_support(modalities)}


def _image_input_support(modalities: object) -> bool | None:
    """解析供应商声明的完整输入类型；缺失或异常是未知，不等于不支持。"""
    if (
        not isinstance(modalities, list)
        or not modalities
        or not all(isinstance(item, str) for item in modalities)
    ):
        return None
    return "image" in modalities
