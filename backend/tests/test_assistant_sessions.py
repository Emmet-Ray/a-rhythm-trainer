"""通过公开 HTTP 接口验证会话，使用真实 SQLite 和模拟模型。"""

import asyncio
import json
import sqlite3
import threading
from concurrent.futures import ThreadPoolExecutor

from assistant_fakes import SELECTION, post, submit

PATH = "/api/assistant/sessions/chat"


def test_http_turn_and_version(assistant_client):
    client = assistant_client
    assert client.get(PATH).status_code == 404
    response = post(client, PATH)
    assert response.headers["x-vercel-ai-ui-message-stream"] == "v1"
    assert response.headers["cache-control"] == "no-store"
    data = [
        line[6:] for line in response.text.splitlines() if line.startswith("data: ")
    ]
    assert data.pop() == "[DONE]"
    events = [json.loads(line) for line in data]
    saved = client.get(PATH).json()
    assert saved["model_selection"] == SELECTION.model_dump()
    assert saved["title"] == "问题"
    assert [m["role"] for m in saved["messages"]] == ["user", "assistant"]
    assert saved["messages"][0]["id"] == "u1"
    (confirmation,) = [e for e in events if e["type"] == "data-conversation-saved"]
    assert (
        confirmation["transient"] and confirmation["data"]["conversation_id"] == "chat"
    )
    assert confirmation["data"]["entry_ids"][-1] == saved["head_id"]
    assert events[0]["messageId"] == saved["messages"][1]["id"]
    assert "rhythm_trainer_provider" not in response.text
    for head in (None, "stale"):
        assert (
            client.post(
                PATH + "/messages", json=submit("chat", "u2", head=head)
            ).status_code
            == 409
        )
    assert client.get(PATH).json() == saved
    assert "data-conversation-saved" in post(client, PATH, "u2").text
    assert len(client.get(PATH).json()["messages"]) == 4
    assert client.delete(PATH).status_code == 204
    assert (
        client.post(
            PATH + "/messages", json=submit("chat", "u3", head=saved["head_id"])
        ).status_code
        == 404
    )
    assert client.get(PATH).status_code == 404


def test_first_failure_leaves_no_record(assistant_client, assistant_model):
    @assistant_model
    async def fail(messages, info):
        yield "未完成"
        raise RuntimeError("PRIVATE")

    stream = post(assistant_client, PATH).text
    assert '"type":"error"' in stream and "PRIVATE" not in stream
    assert "data-conversation-saved" not in stream
    assert assistant_client.get(PATH).status_code == 404
    assert assistant_client.get("/api/assistant/sessions").json()["total"] == 0

    @assistant_model
    async def recover(messages, info):
        yield "回答"

    assert "data-conversation-saved" in post(assistant_client, PATH).text


def test_running_turn_blocks_mutations_and_releases_on_finish(
    assistant_client, assistant_model
):
    client = assistant_client
    post(client, PATH)
    ready, release = threading.Event(), threading.Event()

    @assistant_model
    async def slow(messages, info):
        yield "开始"
        ready.set()
        assert await asyncio.to_thread(release.wait, 5)
        yield "结束"

    choice = SELECTION.model_dump()
    with ThreadPoolExecutor() as pool:
        future = pool.submit(post, client, PATH, "u2")
        try:
            assert ready.wait(3)
            assert client.put(PATH + "/model", json=choice).status_code == 409
            assert (
                client.put(PATH + "/title", json={"title": "改名"}).status_code == 409
            )
            assert client.delete(PATH).status_code == 409
            assert post(client, PATH, "u3").status_code == 409
        finally:
            release.set()
        assert "data-conversation-saved" in future.result().text
    assert client.put(PATH + "/model", json=choice).json() == {
        "model_selection": choice,
    }
    assert client.delete(PATH).status_code == 204


def test_session_rename(assistant_client, monkeypatch):
    client = assistant_client
    post(client, PATH)
    assert (
        client.put(PATH + "/title", json={"title": " 我的节奏练习 "}).json()["title"]
        == "我的节奏练习"
    )
    for title in ["", "   ", "a" * 61, "第一行\n第二行"]:
        assert client.put(PATH + "/title", json={"title": title}).status_code == 422
    assert "data-conversation-saved" in post(client, PATH, "u2").text

    async def fail(*args, **kwargs):
        raise sqlite3.OperationalError("private")

    monkeypatch.setattr(client.app.state.assistant_sessions.sdk, "update", fail)
    res = client.put(PATH + "/title", json={"title": "新名称"})
    assert res.status_code == 503 and "private" not in res.text
    assert client.get(PATH).json()["title"] == "我的节奏练习"
