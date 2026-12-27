import asyncio
import json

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


def submit(text, message_id="1", conversation_id="new"):
    return {"trigger": "submit-message", "id": conversation_id, "messages": [
        {"id": message_id, "role": "user", "parts": [{"type": "text", "text": text}]}
    ]}


def saved_id(response):
    for line in response.text.splitlines():
        if line.startswith("data: {"):
            event = json.loads(line.removeprefix("data: "))
            if event["type"] == "data-conversation-saved":
                return event["data"]["conversation_id"]
    pytest.fail("未收到会话保存事件")


def test_conversation_survives_restart_without_key(monkeypatch, tmp_path):
    monkeypatch.delenv("DEEPSEEK_API_KEY", raising=False)
    with TestClient(create_chat_app(), headers={"Origin": "http://localhost:5173"}) as client:
        assert not (tmp_path / "instance.conversations.db").exists()
        assert client.get("/api/conversations").json() == []
        response = client.post("/api/chat", json=submit("切分音"))
        assert response.headers["x-vercel-ai-ui-message-stream"] == "v1"
        assert response.text.rstrip().endswith("data: [DONE]")
        conversation_id = saved_id(response)
        assert conversation_id != "new"
        assert (tmp_path / "instance.conversations.db").is_file()

    with TestClient(create_app()) as restarted:
        assert restarted.get("/api/conversations").json()[0]["id"] == conversation_id
        response = restarted.get(f"/api/conversations/{conversation_id}")
        assert [m["role"] for m in response.json()["messages"]] == ["user", "assistant"]
        assert restarted.get("/api/conversations/another").status_code == 404


def test_newest_conversation_first_even_after_follow_up(client):
    question = "  切分音  \n " + "很长的问题" * 10
    first_id = saved_id(client.post("/api/chat", json=submit(question)))
    second_id = saved_id(client.post("/api/chat", json=submit("三连音")))
    summaries = client.get("/api/conversations").json()
    assert first_id != second_id
    assert [item["id"] for item in summaries] == [second_id, first_id]
    assert summaries[0]["createdAt"] >= summaries[1]["createdAt"]
    assert summaries[1]["title"] == ("切分音 " + "很长的问题" * 10)[:40]
    assert saved_id(client.post("/api/chat", json=submit("再解释一下", "2", first_id))) == first_id
    assert client.get("/api/conversations").json() == summaries


def test_follow_up_uses_stored_history_and_only_saves_completed_turns(client):
    client.post("/api/chat", json=submit("模拟失败"))
    assert client.get("/api/conversations").json() == []
    conversation_id = saved_id(client.post("/api/chat", json=submit("切分音")))
    url = f"/api/conversations/{conversation_id}"
    first = client.get(url).json()
    client.post("/api/chat", json=submit("模拟失败", "2", conversation_id))
    assert client.get(url).json() == first

    def follow_up(question, message_id):
        return client.post("/api/chat", json={
            **submit(question, message_id, conversation_id), "pydanticAiEntryId": first["headId"],
        })

    assert "切分音" in follow_up("再解释一下", "3").text
    saved = client.get(url).json()
    assert [m["role"] for m in saved["messages"]] == ["user", "assistant"] * 2
    assert saved["messages"][:2] == first["messages"]
    assert saved["headId"] != first["headId"]
    follow_up("过期页面", "4")
    assert client.get(url).json() == saved


def test_invalid_chat_request(client):
    assert client.post("/api/chat", json=submit("问题", conversation_id="missing")).status_code == 404
    response = client.post("/api/chat", json={"trigger": "submit-message", "id": "new", "messages": [42]})
    assert response.status_code == 422
    assert client.get("/api/conversations").json() == []


def test_chat_without_key(monkeypatch):
    monkeypatch.delenv("DEEPSEEK_API_KEY", raising=False)
    with TestClient(create_app()) as client:
        assert client.post("/api/chat", json=submit("切分音")).status_code == 403
        response = client.post("/api/chat", headers={"Origin": "http://localhost:5173"}, json=submit("切分音"))
        assert response.status_code == 503
        assert response.json()["detail"]["code"] == "model_not_configured"


def test_rename_only_changes_title(client):
    conversation_id = saved_id(client.post("/api/chat", json=submit("原题")))
    url = f"/api/conversations/{conversation_id}"
    history = client.get(url).json()
    saved_id(client.post("/api/chat", json=submit("另一题")))
    summaries = client.get("/api/conversations").json()
    for title in ("   ", "长" * 41):
        assert client.patch(url, json={"title": title}).status_code == 422
    assert client.patch(url, json={"title": "  练习切分音  "}).status_code == 204
    summaries[1]["title"] = "练习切分音"
    assert client.get("/api/conversations").json() == summaries
    assert client.get(url).json() == history
    client.post("/api/chat", json={**submit("追问", "2", conversation_id), "pydanticAiEntryId": history["headId"]})
    assert client.get("/api/conversations").json() == summaries
    assert len(client.get(url).json()["messages"]) == 4


def test_delete_removes_only_selected_conversation(client):
    first_id = saved_id(client.post("/api/chat", json=submit("切分音")))
    second_id = saved_id(client.post("/api/chat", json=submit("休止符")))
    url = f"/api/conversations/{first_id}"
    assert client.delete(url, headers={"Origin": "https://other.example"}).status_code == 403
    assert client.get(url).status_code == 200
    assert client.delete(url).status_code == 204
    assert client.delete(url).status_code == 204
    assert client.get(url).status_code == 404
    assert client.patch(url, json={"title": "已删除"}).status_code == 404
    assert client.post("/api/chat", json=submit("追问", "2", first_id)).status_code == 404
    assert [item["id"] for item in client.get("/api/conversations").json()] == [second_id]
    assert client.get(f"/api/conversations/{second_id}").status_code == 200
