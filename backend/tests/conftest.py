from pathlib import Path

import pytest
from alembic import command
from alembic.config import Config

from db.database import create_database_engine


@pytest.fixture
def migration_config():
    return Config(str(Path(__file__).resolve().parents[1] / "alembic.ini"))


@pytest.fixture
def migrated_db(tmp_path, monkeypatch, migration_config):
    # 所有业务表测试均真实执行迁移，但只指向本次测试的临时数据库。
    monkeypatch.setenv("DATABASE_URL", f"sqlite:///{tmp_path / 'test.db'}")
    command.upgrade(migration_config, "head")
    engine = create_database_engine()
    yield engine
    engine.dispose()


@pytest.fixture(autouse=True)
def isolated_assistant_data(tmp_path, monkeypatch):
    monkeypatch.setenv("AI_SESSIONS_DIR", str(tmp_path / "assistant-sessions"))
    path = tmp_path / "connections.json"
    monkeypatch.setenv("AI_CONNECTIONS_FILE", str(path))
    return path


@pytest.fixture(autouse=True)
def isolated_instance_database(tmp_path, monkeypatch):
    monkeypatch.setenv("DATABASE_URL", f"sqlite:///{tmp_path / 'instance.db'}")


@pytest.fixture(autouse=True)
def mock_model_completion(monkeypatch):
    """SDK 的两个进程内假模型不发送结束原因，仅为它们补上正常结束信号。"""
    from pydantic_ai.models.function import FunctionStreamedResponse
    from pydantic_ai.models.test import TestStreamedResponse

    for stream in (TestStreamedResponse, FunctionStreamedResponse):
        monkeypatch.setattr(stream, "finish_reason", "stop")


@pytest.fixture
def configured_assistant(isolated_assistant_data, monkeypatch):
    """让 HTTP 测试经过真实的模型准备和依赖注入，只替换供应商客户端。"""
    from contextlib import asynccontextmanager
    from pydantic_ai.models.test import TestModel
    from assistant.models import ModelService
    from assistant.models.providers import deepseek
    from assistant_fakes import SELECTION

    @asynccontextmanager
    async def create_model(name, credential):
        yield TestModel(call_tools=[], custom_output_text="回答")

    with ModelService(isolated_assistant_data).storage.edit() as state:
        state[SELECTION.provider].update(
            key="test-only", models=[{"id": SELECTION.model}]
        )
    monkeypatch.setattr(deepseek, "create_model", create_model)
    return SELECTION


@pytest.fixture
def assistant_client(configured_assistant):
    from fastapi.testclient import TestClient
    from main import create_app

    with TestClient(create_app(), headers={"Origin": "http://localhost:5173"}) as client:
        yield client


@pytest.fixture
def assistant_model(configured_assistant, monkeypatch):
    """替换供应商的响应，仍走完整 HTTP、Agent、工具和持久化。"""
    from contextlib import asynccontextmanager
    from pydantic_ai.models.function import FunctionModel
    from assistant.models.providers import deepseek

    def use(reply):
        @asynccontextmanager
        async def create_model(name, credential):
            yield FunctionModel(stream_function=reply)

        monkeypatch.setattr(deepseek, "create_model", create_model)
        return reply

    return use
