import os
from collections.abc import AsyncGenerator
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from pydantic import BaseModel
from sqlalchemy.exc import SQLAlchemyError

from api.assistant import router as assistant_router
from api.custom_exercises import router as custom_exercise_router
from api.dependencies import AppResources
from api.http_policy import ApiCacheControlMiddleware
from api.local_data import router as local_data_router
from api.model_connections import router as connections_router, callback_router
from assistant.models import ModelService, ModelConnectionError
from assistant.sessions import SessionBusy, SessionStorageError, SessionStore
from db.database import create_database_engine
from settings import HttpSettings


class ErrorResponse(BaseModel):
    detail: str


def create_app(*, resources: AppResources | None = None) -> FastAPI:
    """测试可注入独立运行时；生产资源在启动时创建、关闭时释放，启动时自动升级实例数据库。"""

    @asynccontextmanager
    async def lifespan(app: FastAPI) -> AsyncGenerator[None, None]:
        engine = None
        sessions_dir = Path(os.getenv("AI_SESSIONS_DIR", "data/assistant-sessions"))
        connections_file = Path(
            os.getenv(
                "AI_CONNECTIONS_FILE",
                str(sessions_dir.parent / "model-connections.json"),
            )
        )
        app.state.model_service = ModelService(connections_file)
        app.state.assistant_sessions = SessionStore(sessions_dir)
        try:
            active_resources = resources
            if active_resources is None:
                from db.initialize import initialize_database

                engine = create_database_engine()
                initialize_database(engine)
                active_resources = AppResources(engine, HttpSettings.from_env())
            app.state.resources = active_resources
            yield
        finally:
            app.state.assistant_sessions.close()
            app.state.assistant_sessions = None
            app.state.resources = None
            if engine is not None:
                engine.dispose()

    app = FastAPI(title="Rhythm Trainer API", lifespan=lifespan)
    app.add_middleware(ApiCacheControlMiddleware)

    # 校验错误可能包含用户输入，数据库错误可能包含 SQL 和参数。
    @app.exception_handler(RequestValidationError)
    async def request_validation_error(_request, _error):
        return JSONResponse({"detail": "请求参数格式错误。"}, status_code=422)

    @app.exception_handler(SQLAlchemyError)
    async def database_error(_request, _error):
        return JSONResponse({"detail": "数据服务暂不可用，请稍后再试。"}, status_code=503)

    @app.exception_handler(SessionBusy)
    async def session_busy_error(_request, error):
        return JSONResponse({"detail": str(error)}, status_code=409)

    @app.exception_handler(SessionStorageError)
    async def storage_error(_request, error):
        return JSONResponse({"detail": str(error)}, status_code=503)

    @app.exception_handler(ModelConnectionError)
    async def connection_error(_request, error):
        return JSONResponse({"detail": str(error)}, status_code=400)

    for router in (connections_router, assistant_router, custom_exercise_router, local_data_router):
        app.include_router(router, responses={422: {"model": ErrorResponse}})
    app.include_router(callback_router)
    return app


app = create_app()
