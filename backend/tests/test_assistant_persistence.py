"""会话保存、恢复和失败场景，全部走真实 HTTP。"""

import asyncio
import json
import sqlite3
from contextlib import closing

import pytest
from assistant_fakes import arguments, post
from fastapi.testclient import TestClient
from pydantic_ai.messages import ToolReturnPart, UserPromptPart
from pydantic_ai.models.function import DeltaToolCall

from assistant.sessions import SessionStorageError, SessionStore
from main import create_app

ROOT = "/api/assistant/sessions"
PATH = ROOT + "/chat"


def tool(index, valid=True):
    return DeltaToolCall(
        name="propose_rhythm_exercise",
        json_args=json.dumps(arguments() if valid else {}),
        tool_call_id=f"call{index}",
    )


def results(messages):
    return [p for m in messages for p in m.parts if isinstance(p, ToolReturnPart)]


@pytest.mark.parametrize("batch", [1, 2])
def test_cards_survive_restart_and_continue(assistant_model, batch):
    @assistant_model
    async def reply(messages, info):
        count = len(results(messages))
        if count < 2:
            yield {i: tool(count + i) for i in range(batch)}
        else:
            yield "两道练习"

    headers = {"Origin": "http://localhost:5173"}
    with TestClient(create_app(), headers=headers) as client:
        assert post(client, PATH).text.count("tool-output-available") == 2
        saved = client.get(PATH).json()
        assert len(saved["messages"]) == 2
        cards = [
            p["output"]["generated_exercise"]["id"]
            for p in saved["messages"][1]["parts"]
            if p.get("state") == "output-available"
        ]
        assert len(set(cards)) == len(cards) == 2
        card = PATH + "/cards/" + cards[0]
        assert client.put(card, json={"answer_viewed": True}).json() == {
            "answer_viewed": True
        }
        assert client.put(card, json={"answer_viewed": False}).json()["answer_viewed"]
        assert (
            client.put(
                PATH + "/cards/missing", json={"answer_viewed": True}
            ).status_code
            == 404
        )
    with TestClient(create_app(), headers=headers) as client:
        restored = client.get(PATH).json()
        assert restored["messages"] == saved["messages"]
        assert restored["card_states"][cards[0]]["answer_viewed"]
        assert "data-conversation-saved" in post(client, PATH, "next").text
        assert len(client.get(PATH).json()["messages"]) == 4


@pytest.mark.parametrize(
    ("invalid", "total", "completed"),
    [({1}, 8, True), (set(), 9, False), ({1, 3}, 8, False)],
)
def test_per_turn_limits(assistant_client, assistant_model, invalid, total, completed):
    @assistant_model
    async def model(messages, info):
        if any(
            isinstance(p, UserPromptPart) and p.content == "下一轮"
            for m in messages
            for p in m.parts
        ):
            yield "下一轮"
            return
        call = len(results(messages)) + 1
        if call <= total + len(invalid):
            yield {0: tool(call, call not in invalid)}
        else:
            yield "完成"

    stream = post(assistant_client, PATH).text
    assert stream.count("tool-output-available") == 8
    assert ("data-conversation-saved" in stream) == completed
    assert ("次数已达上限" in stream) != completed
    if completed:
        assert (
            "data-conversation-saved"
            in post(assistant_client, PATH, "u2", "下一轮").text
        )
    else:
        assert assistant_client.get(PATH).status_code == 404


@pytest.mark.parametrize("timeout", [True, False])
def test_failed_turn_discards_partial_card(
    assistant_client, assistant_model, monkeypatch, timeout
):
    if timeout:
        monkeypatch.setattr("assistant.agent.RUN_TIMEOUT_SECONDS", 0.35)

    @assistant_model
    async def model(messages, info):
        if not results(messages):
            yield {0: tool(1)}
        else:
            yield "未完成的回复"
            if timeout:
                await asyncio.Event().wait()
            raise RuntimeError("PRIVATE")

    stream = post(assistant_client, PATH).text
    assert "tool-output-available" in stream and "未完成的回复" in stream
    assert "PRIVATE" not in stream and "data-conversation-saved" not in stream
    assert ("助手运行超时" if timeout else "助手运行失败") in stream
    assert assistant_client.get(PATH).status_code == 404


def test_tool_retry_and_continuation(assistant_client, assistant_model):
    @assistant_model
    async def model(messages, info):
        if not results(messages):
            yield {0: tool(1, False)}
        else:
            assert results(messages)[0].outcome == "retried"
            yield "请补充谱面"

    post(assistant_client, PATH)
    saved = assistant_client.get(PATH).json()["messages"]
    assert any(p.get("state") == "output-error" for p in saved[1]["parts"])
    assert "data-conversation-saved" in post(assistant_client, PATH, "u2").text


def test_listing_only_reads_summaries(assistant_client, monkeypatch):
    client = assistant_client
    post(client, PATH)
    post(client, ROOT + "/other")
    client.put(PATH + "/title", json={"title": "置顶"})

    async def unexpected(*args, **kwargs):
        pytest.fail("列表不应读取历史")

    monkeypatch.setattr(
        client.app.state.assistant_sessions.sdk, "read_history", unexpected
    )
    page = client.get(ROOT + "?limit=1").json()
    assert page["total"] == 2 and page["sessions"][0]["title"] == "置顶"
    assert client.get(ROOT + "?offset=1").json()["sessions"][0]["id"] == "other"


def test_second_writer_is_rejected_and_lock_released(tmp_path):
    with closing(SessionStore(tmp_path)), pytest.raises(SessionStorageError):
        SessionStore(tmp_path)
    SessionStore(tmp_path).close()


@pytest.mark.parametrize("operation", ["save", "update"])
def test_storage_failure(assistant_client, monkeypatch, operation):
    async def fail(*args, **kwargs):
        raise sqlite3.OperationalError("private-path")

    client = assistant_client
    with monkeypatch.context() as patch:
        patch.setattr(client.app.state.assistant_sessions.sdk, operation, fail)
        if operation == "save":
            with pytest.warns(UserWarning):
                stream = post(client, PATH).text
            assert (
                '"type":"error"' in stream and "data-conversation-saved" not in stream
            )
            assert client.get(PATH).status_code == 404
        else:
            stream = post(client, PATH).text
            assert "data-conversation-saved" in stream and "[DONE]" in stream
            assert len(client.get(PATH).json()["messages"]) == 2
        assert "private-path" not in stream
    assert (
        "data-conversation-saved"
        in post(client, PATH if operation == "save" else ROOT + "/retry").text
    )
