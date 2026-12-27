"""仅用于浏览器回归。创建隔离实例，不加载日常配置或访问供应商。"""

import asyncio
import json
import os
from contextlib import asynccontextmanager
from contextvars import ContextVar
from urllib.parse import unquote
from uuid import uuid4
from pathlib import Path
from tempfile import TemporaryDirectory

from pydantic_ai.messages import ToolReturnPart, UserPromptPart
from pydantic_ai.models.function import (
    DeltaToolCall,
    FunctionModel,
    FunctionStreamedResponse,
)

from assistant.models import ModelService
from assistant.models.providers import deepseek
from main import create_app


exercise = ContextVar("exercise", default=None)


async def reply(messages, info):
    text = next(
        part.content
        for message in reversed(messages)
        for part in reversed(message.parts)
        if isinstance(part, UserPromptPart)
    )
    if text == "fail":
        raise RuntimeError("private provider error")
    if text == "slow":
        yield "生成中"
        await asyncio.sleep(45)
    if (exercise.get() or text == "tool") and not isinstance(
        messages[-1].parts[-1], ToolReturnPart
    ):
        args = exercise.get() or {
            "title": "测试卡片",
            "description": "测试",
            "exercise": {
                "timeSignature": {"beats": 4, "beatType": 4},
                "measures": [{"elements": [{"kind": "note", "noteValue": "whole"}]}],
            },
        }
        yield {
            0: DeltaToolCall(
                name="propose_rhythm_exercise",
                json_args=json.dumps(args),
                tool_call_id=uuid4().hex,
            )
        }
    else:
        yield "模拟回答"


@asynccontextmanager
async def create_model(name, credential):
    yield FunctionModel(stream_function=reply)


def create_test_app():
    temp = TemporaryDirectory()
    directory = Path(temp.name)
    connections = directory / "connections.json"
    os.environ.update(
        DATABASE_URL=f"sqlite:///{directory}/test.db",
        AI_SESSIONS_DIR=str(directory / "sessions"),
        AI_CONNECTIONS_FILE=str(connections),
        ALLOWED_ORIGINS="http://127.0.0.1:5187",
    )
    with ModelService(connections).storage.edit() as state:
        state["deepseek"].update(
            key="fake",
            models=[
                deepseek.catalog_model(name, name, ["text", "image"])
                for name in ("test", "other")
            ],
        )
    FunctionStreamedResponse.finish_reason = "stop"
    deepseek.create_model = create_model
    deepseek.list_models = lambda credential: [
        deepseek.catalog_model(name, name, ["text", "image"])
        for name in ("test", "other")
    ]
    app = create_app()
    app.state.test_directory = temp

    @app.get("/api/test/assistant")
    def check_test_instance():
        return {"isolated": True}

    # 仅在隔离测试进程中让浏览器指定工具参数。请求、工具校验、历史与 SSE 走生产路径。
    async def isolated(scope, receive, send):
        raw = dict(scope.get("headers", [])).get(b"x-test-exercise")
        token = exercise.set(json.loads(unquote(raw.decode())) if raw else None)
        try:
            await app(scope, receive, send)
        finally:
            exercise.reset(token)

    return isolated
