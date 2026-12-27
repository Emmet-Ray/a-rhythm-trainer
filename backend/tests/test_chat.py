import asyncio

import pytest
from fastapi.testclient import TestClient
from pydantic_ai import Agent
from pydantic_ai.models.function import FunctionModel

from api.assistant import get_agent
from main import create_app


async def respond(messages, info):
    question = messages[-1].parts[-1].content
    if question == "模拟失败":
        raise RuntimeError("private provider error")
    if question == "慢速回复":
        yield "第一拍"
        await asyncio.sleep(15)
        yield "最后一拍"
    else:
        yield "第一个问题是"
        yield messages[0].parts[0].content


def create_chat_app():
    app = create_app()
    app.dependency_overrides[get_agent] = lambda: Agent(FunctionModel(stream_function=respond))
    return app


@pytest.fixture
def client():
    with TestClient(create_chat_app(), headers={"Origin": "http://localhost:5173"}) as value:
        yield value


def submit(text):
    return {"trigger": "submit-message", "id": "chat", "messages": [
        {"id": "1", "role": "user", "parts": [{"type": "text", "text": text}]}
    ]}


def test_chat_stream(client):
    response = client.post("/api/chat", json=submit("切分音"))
    assert response.status_code == 200
    assert response.headers["x-vercel-ai-ui-message-stream"] == "v1"
    assert "切分音" in response.text
    assert response.text.rstrip().endswith("data: [DONE]")


def test_invalid_chat_request(client):
    response = client.post("/api/chat", json={"trigger": "submit-message", "id": "chat", "messages": [42]})
    assert response.status_code == 422


def test_chat_without_key(monkeypatch):
    monkeypatch.delenv("DEEPSEEK_API_KEY", raising=False)
    with TestClient(create_app()) as client:
        assert client.post("/api/chat", json=submit("切分音")).status_code == 403
        response = client.post("/api/chat", headers={"Origin": "http://localhost:5173"}, json=submit("切分音"))
        assert response.status_code == 503
        assert "DEEPSEEK_API_KEY" in response.text
