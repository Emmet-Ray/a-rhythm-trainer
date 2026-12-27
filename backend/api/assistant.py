"""会话管理和 Vercel AI 消息接口。"""

import sqlite3
from collections.abc import AsyncIterator
from contextlib import AsyncExitStack, aclosing
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response
from pydantic import ValidationError
from pydantic_ai.exceptions import UserError

from api.assistant_ui import ChatRequest, session_snapshot, stream_response
from api.dependencies import ModelServiceDep
from api.http_policy import OriginCheckedRoute
from assistant.models import ModelConnectionError, SelectionInput
from assistant.sessions import (
    CardState,
    SessionBusy,
    SessionMetadata,
    SessionStorageError,
    SessionStore,
    SessionTitle,
)


async def get_session_store(request: Request) -> AsyncIterator[SessionStore]:
    try:
        yield request.app.state.assistant_sessions
    except KeyError:
        raise HTTPException(404, "会话不存在。") from None
    except (sqlite3.Error, OSError, UserError, ValidationError) as error:
        raise SessionStorageError(
            "会话数据库读写失败，请检查磁盘和会话备份。"
        ) from error


SessionStoreDep = Annotated[SessionStore, Depends(get_session_store)]


async def request_resources():
    # 响应流关闭后才释放本轮模型和会话。
    async with AsyncExitStack() as resources:
        yield resources


router = APIRouter(
    prefix="/api/assistant", tags=["assistant"], route_class=OriginCheckedRoute
)


@router.get("/sessions")
async def list_sessions(
    store: SessionStoreDep,
    offset: int = Query(default=0, ge=0),
    limit: int = Query(default=30, ge=1, le=100),
):
    return await store.list(offset=offset, limit=limit)


@router.get("/sessions/{session_id}")
async def read_session(session_id: str, store: SessionStoreDep):
    return await session_snapshot(store, await store.get(session_id))


@router.put("/sessions/{session_id}/model")
async def select_model(
    session_id: str,
    body: SelectionInput,
    models: ModelServiceDep,
    store: SessionStoreDep,
):
    info = models.validate_selection(body)
    await store.select_model(
        session_id, body, supports_images=info.get("supports_images")
    )
    return {"model_selection": body}


@router.put("/sessions/{session_id}/title")
async def rename_session(session_id: str, body: SessionTitle, store: SessionStoreDep):
    return await store.rename(session_id, body.title)


@router.delete("/sessions/{session_id}", status_code=204, response_class=Response)
async def delete_session(session_id: str, store: SessionStoreDep):
    await store.delete(session_id)


@router.put("/sessions/{session_id}/cards/{exercise_id}")
async def save_card(
    session_id: str, exercise_id: str, state: CardState, store: SessionStoreDep
):
    try:
        return await store.update_card(session_id, exercise_id, state)
    except KeyError:
        raise HTTPException(404, "当前对话中没有这份练习。") from None


@router.post("/sessions/{session_id}/messages")
async def chat(
    session_id: str,
    body: ChatRequest,
    store: SessionStoreDep,
    models: ModelServiceDep,
    resources: Annotated[AsyncExitStack, Depends(request_resources, scope="request")],
):
    if session_id != body.id or session_id == "new":
        raise HTTPException(422, "会话 ID 不匹配。")
    record = await resources.enter_async_context(store.sending(session_id))
    if record is None:
        if body.pydantic_ai_entry_id is not None:
            raise HTTPException(404, "会话已经删除。")
        if body.model_selection is None:
            raise HTTPException(422, "首次发送需要指定模型。")
        selection = body.model_selection
    else:
        if (
            body.pydantic_ai_entry_id != record.head_id
            or body.model_selection is not None
        ):
            raise SessionBusy("会话已变化，请同步后重试。")
        selection = SessionMetadata.read(record).model_selection
    try:
        model = await resources.enter_async_context(models.for_turn(selection))
    except ModelConnectionError as error:
        raise HTTPException(503, str(error)) from error
    if body.image_count and model.supports_images is False:
        raise HTTPException(422, "请选择支持图片的模型")

    async def initialize(_):
        await store.initialize(session_id, body.title, model.selection)

    response = stream_response(
        store, record, body, model, on_complete=initialize if record is None else None
    )
    await resources.enter_async_context(aclosing(response.body_iterator))
    return response
