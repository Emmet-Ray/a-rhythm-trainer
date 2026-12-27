import asyncio

import pytest
from fastapi.testclient import TestClient
from pydantic_ai import Agent
from pydantic_ai.models.function import FunctionModel

from api.assistant import get_rhythm_agent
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
    app.dependency_overrides[get_rhythm_agent] = lambda: Agent(FunctionModel(stream_function=respond))
    return app


@pytest.fixture
def client():
    with TestClient(create_chat_app(), headers={"Origin": "http://localhost:5173"}) as value:
        yield value


def submit(text, message_id="1"):
    return {"trigger": "submit-message", "id": "chat", "messages": [
        {"id": message_id, "role": "user", "parts": [{"type": "text", "text": text}]}
    ]}


def test_chat_stream(client):
    response = client.post("/api/chat", json=submit("切分音"))
    assert response.status_code == 200
    assert response.headers["x-vercel-ai-ui-message-stream"] == "v1"
    assert "切分音" in response.text
    assert response.text.rstrip().endswith("data: [DONE]")


def test_conversation_survives_restart_without_key(monkeypatch, tmp_path):
    monkeypatch.delenv("DEEPSEEK_API_KEY", raising=False)
    with TestClient(create_chat_app(), headers={"Origin": "http://localhost:5173"}) as client:
        conversation_db_path = tmp_path / "instance.conversations.db"
        assert not conversation_db_path.exists()
        assert client.get("/api/conversations/chat").status_code == 404
        client.post("/api/chat", json=submit("切分音"))
        assert conversation_db_path.is_file()

    with TestClient(create_app()) as restarted:
        response = restarted.get("/api/conversations/chat")
        assert response.status_code == 200
        assert [m["role"] for m in response.json()["messages"]] == ["user", "assistant"]
        assert restarted.get("/api/conversations/another").status_code == 404


def test_follow_up_uses_stored_history_and_only_saves_completed_turns(client):
    url = "/api/conversations/chat"
    client.post("/api/chat", json=submit("模拟失败"))
    assert client.get(url).status_code == 404
    client.post("/api/chat", json=submit("切分音", "2"))
    first = client.get(url).json()
    client.post("/api/chat", json=submit("模拟失败", "3"))
    assert client.get(url).json() == first

    reply = client.post("/api/chat", json={**submit("再解释一下", "4"), "pydanticAiEntryId": first["headId"]})
    assert "切分音" in reply.text
    saved = client.get(url).json()
    assert [m["role"] for m in saved["messages"]] == ["user", "assistant"] * 2
    assert saved["messages"][:2] == first["messages"]
    assert saved["headId"] != first["headId"]
    client.post("/api/chat", json={**submit("过期页面", "5"), "pydanticAiEntryId": first["headId"]})
    assert client.get(url).json() == saved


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
