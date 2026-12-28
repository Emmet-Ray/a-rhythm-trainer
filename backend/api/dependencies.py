"""单用户实例资源；数据库与登录无关。"""

from dataclasses import dataclass
from typing import Annotated

from fastapi import Depends, Request
from pydantic_ai.conversation_store import ConversationStore
from sqlalchemy import Engine

from assistant.models import AssistantModels
from settings import HttpSettings


@dataclass(frozen=True)
class AppResources:
    engine: Engine
    settings: HttpSettings
    conversation_store: ConversationStore
    assistant_models: AssistantModels


def get_assistant_models(request: Request) -> AssistantModels:
    return request.app.state.resources.assistant_models


def get_conversation_store(request: Request) -> ConversationStore:
    return request.app.state.resources.conversation_store


def get_database_engine(request: Request) -> Engine:
    return request.app.state.resources.engine


def get_http_settings(request: Request) -> HttpSettings:
    return request.app.state.resources.settings


DatabaseEngine = Annotated[Engine, Depends(get_database_engine)]
