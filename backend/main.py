from collections.abc import AsyncGenerator
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from pydantic import BaseModel
from pydantic_ai_harness.conversation_store import SqliteConversationStore
from sqlalchemy.exc import SQLAlchemyError

from api.assistant import router as assistant_router
from api.conversations import router as conversations_router
from api.custom_exercises import router as custom_exercise_router
from api.dependencies import AppResources
from api.http_policy import ApiCacheControlMiddleware
from api.local_data import router as local_data_router
from db.database import create_database_engine
from settings import HttpSettings


class ErrorResponse(BaseModel):
    detail: str


def create_app(*, resources: AppResources | None = None) -> FastAPI:
    """测试可注入独立运行时；生产资源在启动时创建、关闭时释放，启动时自动升级实例数据库。"""

    @asynccontextmanager
    async def lifespan(app: FastAPI) -> AsyncGenerator[None, None]:
        engine = None
        try:
            active_resources = resources
            if active_resources is None:
                from db.initialize import initialize_database

                engine = create_database_engine()
                initialize_database(engine)
                # Harness 独立管理会话库的表结构和 WAL，与业务库共用数据目录。
                conversation_db_path = Path(engine.url.database).with_suffix(".conversations.db")
                active_resources = AppResources(
                    engine=engine,
                    settings=HttpSettings.from_env(),
                    conversation_store=SqliteConversationStore(database=conversation_db_path),
                )
            app.state.resources = active_resources
            yield
        finally:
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

    app.include_router(assistant_router)
    app.include_router(conversations_router)
    for router in (custom_exercise_router, local_data_router):
        app.include_router(router, responses={422: {"model": ErrorResponse}})
    return app


app = create_app()
