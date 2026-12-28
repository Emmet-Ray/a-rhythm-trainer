import asyncio
import json

import pytest
from fastapi.testclient import TestClient
from pydantic_ai import BinaryContent, ModelResponse, RequestUsage, Tool, ToolReturnPart
from pydantic_ai.models.function import DeltaToolCall, FunctionModel
from sqlalchemy import text
from sqlalchemy.exc import SQLAlchemyError

from api.assistant import _token_metadata
from assistant.agent import create_rhythm_exercise
from api.dependencies import get_assistant_models
from main import create_app

FLASH = "deepseek:deepseek-flash"
PRO = "deepseek:deepseek-v4-pro"
CODEX = "openai-codex:gpt-5.4"
CHAT_URL = "/api/assistant/chat"
CONVERSATIONS_URL = "/api/assistant/conversations"


async def respond(messages, info):
    # 工具可用性变化时，框架会在提问或工具结果之后附加说明。
    part = messages[-1].parts[0]
    if isinstance(part, ToolReturnPart) and part.tool_name == "get_practice_history":
        if part.outcome != "success":
            yield "练习记录读取失败。"
        elif not part.content:
            yield "没有查到练习记录。"
        elif part.content.record.mode == "dictation":
            yield "这次听写看过答案。" if part.content.attempts[-1].viewedAnswer else "这次听写没看答案。"
        else:
            yield "已读取击拍记录。"
        return
    if isinstance(part, ToolReturnPart) and part.outcome == "success":
        if part.tool_call_id == "fail_after_tool":
            raise RuntimeError("private provider error")
        yield "练习已准备好。"
        return
    question = "出一道击拍题" if isinstance(part, ToolReturnPart) else part.content
    if isinstance(part, ToolReturnPart) and part.tool_call_id.startswith("invalid_"):
        if not any(tool.name == "create_rhythm_exercise" for tool in info.function_tools):
            yield "我生成的第 1 小节少了一拍。"
            yield "可以试试只练前两小节。"
            return
        question = "连续缺拍"
    from_score_image = not isinstance(question, str) or question == "只练刚才谱图的前两小节"
    if not isinstance(question, str):
        assert any(isinstance(item, BinaryContent) and item.is_image and item.data for item in question)
    if from_score_image:
        question = "出一道击拍题"
    if question == "我刚才练得怎么样？" or question.startswith("查询练习 "):
        args = question.partition(" ")[2] or "{}"
        yield {0: DeltaToolCall(name="get_practice_history", json_args=args, tool_call_id=f"read_{len(messages)}")}
        return
    if question in ("出一道击拍题", "出一道听写题", "先出一道缺拍的题", "连续缺拍", "出题后模拟失败"):
        args = {
            "mode": "dictation" if "听写" in question else "tapping",
            "name": "四分音符与休止符",
            "fromScoreImage": from_score_image,
            "exercise": {
                "timeSignature": {"beats": 2, "beatType": 4},
                "measures": [
                    {"elements": [{"kind": kind, "noteValue": "quarter"} for kind in ("note", "rest")]},
                    {"elements": [{"kind": "note", "noteValue": "half"}]},
                ],
            },
        }
        if question in ("先出一道缺拍的题", "连续缺拍"):
            args["exercise"]["measures"][0]["elements"].pop()
        call_id = "fail_after_tool" if question == "出题后模拟失败" else f"call_{len(messages)}"
        if question == "连续缺拍":
            call_id = f"invalid_{len(messages)}"
        yield {0: DeltaToolCall(name="create_rhythm_exercise", json_args=json.dumps(args), tool_call_id=call_id)}
        return
    if question == "模拟失败":
        raise RuntimeError("private provider error")
    if question == "慢速回复":
        yield "第一拍"
        await asyncio.sleep(15)
        yield "最后一拍"
    else:
        yield "第一个问题是"
        first = messages[0].parts[0].content
        yield first if isinstance(first, str) else "谱图击拍练习"


class MockModel(FunctionModel):
    @property
    def model_id(self):
        return self.model_name


class MockAssistantModels:
    def __init__(self, stream=respond):
        self.stream = stream
        self.key_source = "environment"

    async def list_models(self, *, refresh: bool = False):
        return {
            "models": [
                {"id": key, "name": key, "supportsImages": key != PRO, "contextWindow": window}
                for key, window in ((FLASH, 1_000_000), (PRO, None), (CODEX, 272_000))
            ],
            "providers": {"deepseek": "ready", "openai-codex": "ready"},
            "deepSeekKeySource": self.key_source,
        }

    async def set_deepseek_key(self, key):
        self.key_source = "file" if key else "environment"
        return await self.list_models()

    def get_model(self, model_id):
        return MockModel(stream_function=self.stream, model_name=model_id)


def create_chat_app():
    app = create_app()
    models = MockAssistantModels()
    app.dependency_overrides[get_assistant_models] = lambda: models
    return app


@pytest.fixture
def client():
    with TestClient(create_chat_app(), headers={"Origin": "http://localhost:5173"}) as value:
        yield value


def submit(text, message_id="1", conversation_id="new"):
    return {"model": FLASH, "trigger": "submit-message", "id": conversation_id, "messages": [
        {"id": message_id, "role": "user", "parts": [{"type": "text", "text": text}]}
    ]}


def stream_events(response, kind):
    for line in response.text.splitlines():
        if line.startswith("data: {"):
            event = json.loads(line.removeprefix("data: "))
            if event["type"] == kind:
                yield event


def saved_id(response):
    for event in stream_events(response, "data-conversation-saved"):
        return event["data"]["conversation_id"]
    pytest.fail("未收到会话保存事件")


def test_conversation_survives_restart_without_key(monkeypatch, tmp_path):
    monkeypatch.delenv("DEEPSEEK_API_KEY", raising=False)
    with TestClient(create_chat_app(), headers={"Origin": "http://localhost:5173"}) as client:
        assert not (tmp_path / "instance.conversations.db").exists()
        assert client.get(CONVERSATIONS_URL).json() == []
        response = client.post(CHAT_URL, json=submit("切分音"))
        assert response.headers["x-vercel-ai-ui-message-stream"] == "v1"
        assert response.text.rstrip().endswith("data: [DONE]")
        conversation_id = saved_id(response)
        assert conversation_id != "new"
        assert (tmp_path / "instance.conversations.db").is_file()

    with TestClient(create_app()) as restarted:
        assert restarted.get(CONVERSATIONS_URL).json()[0]["id"] == conversation_id
        response = restarted.get(f"{CONVERSATIONS_URL}/{conversation_id}")
        assert [m["role"] for m in response.json()["messages"]] == ["user", "assistant"]
        assert restarted.get(f"{CONVERSATIONS_URL}/another").status_code == 404


def test_newest_conversation_first_even_after_follow_up(client):
    question = "  切分音  \n " + "很长的问题" * 10
    first_id = saved_id(client.post(CHAT_URL, json=submit(question)))
    second_id = saved_id(client.post(CHAT_URL, json=submit("三连音")))
    summaries = client.get(CONVERSATIONS_URL).json()
    assert first_id != second_id
    assert [item["id"] for item in summaries] == [second_id, first_id]
    assert summaries[0]["createdAt"] >= summaries[1]["createdAt"]
    assert summaries[1]["title"] == ("切分音 " + "很长的问题" * 10)[:40]
    assert saved_id(client.post(CHAT_URL, json=submit("再解释一下", "2", first_id))) == first_id
    assert client.get(CONVERSATIONS_URL).json() == summaries


def test_follow_up_uses_stored_history_and_only_saves_completed_turns(client):
    client.post(CHAT_URL, json=submit("模拟失败"))
    assert client.get(CONVERSATIONS_URL).json() == []
    conversation_id = saved_id(client.post(CHAT_URL, json=submit("切分音")))
    url = f"{CONVERSATIONS_URL}/{conversation_id}"
    first = client.get(url).json()
    client.post(CHAT_URL, json=submit("模拟失败", "2", conversation_id))
    assert client.get(url).json() == first

    def follow_up(question, message_id):
        return client.post(CHAT_URL, json={
            **submit(question, message_id, conversation_id), "pydanticAiEntryId": first["headId"],
        })

    assert "切分音" in follow_up("再解释一下", "3").text
    saved = client.get(url).json()
    assert [m["role"] for m in saved["messages"]] == ["user", "assistant"] * 2
    assert saved["messages"][:2] == first["messages"]
    assert saved["headId"] != first["headId"]
    follow_up("过期页面", "4")
    assert client.get(url).json() == saved


def test_token_usage_is_reported_once_per_turn_in_stream_and_history(client):
    first = client.post(CHAT_URL, json=submit("切分音"))
    conversation_id = saved_id(first)
    second = client.post(CHAT_URL, json=submit("先出一道缺拍的题", "2", conversation_id))

    def streamed_usage(response):
        usage, = [event["messageMetadata"]["usage"] for event in stream_events(response, "message-metadata")
                  if "usage" in event["messageMetadata"]]
        return usage

    # 用模拟模型实际记录的用量核对纠错、重新出题、最终回答这三次请求。
    entries = client.portal.call(client.app.state.resources.conversation_store.load_entries, conversation_id)
    requests = [entry.message.usage for entry in entries if entry.message.kind == "response"]
    assert len(requests) == 4
    assert next(stream_events(second, "message-metadata"))["messageMetadata"]["contextTokens"] == requests[-1].total_tokens
    assert streamed_usage(second) == {
        "inputTokens": sum(r.input_tokens for r in requests[1:]),
        "outputTokens": sum(r.output_tokens for r in requests[1:]),
    }
    messages = client.get(f"{CONVERSATIONS_URL}/{conversation_id}").json()["messages"]
    assert messages[-1]["metadata"]["contextTokens"] == requests[-1].total_tokens
    assert [(i, m["metadata"]["usage"]) for i, m in enumerate(messages) if "usage" in m["metadata"]] == [
        (1, streamed_usage(first)), (len(messages) - 1, streamed_usage(second)),
    ]


def test_cache_and_reasoning_tokens_are_subtotals():
    first = ModelResponse(parts=[], usage=RequestUsage(
        input_tokens=100, output_tokens=20, cache_read_tokens=60,
        details={"prompt_cache_hit_tokens": 60}, output_reasoning_tokens=12,
    ))
    second = ModelResponse(parts=[], usage=RequestUsage(
        input_tokens=200, output_tokens=30, details={"prompt_cache_hit_tokens": 0},
    ))
    assert _token_metadata([first, second])["contextTokens"] == 230
    missing = ModelResponse(parts=[])
    assert _token_metadata([first, missing]) == {}
    assert _token_metadata([missing, second]) == {"contextTokens": 230}
    assert _token_metadata([first, second])["usage"] == {
        "inputTokens": 300, "outputTokens": 50, "cachedInputTokens": 60, "reasoningTokens": 12,
    }
    assert _token_metadata([second])["usage"]["cachedInputTokens"] == 0
    deepseek = ModelResponse(parts=[], usage=RequestUsage(input_tokens=100, details={"prompt_cache_hit_tokens": 40}))
    standard = ModelResponse(parts=[], usage=RequestUsage(input_tokens=200, cache_read_tokens=80))
    assert _token_metadata([deepseek, standard])["usage"]["cachedInputTokens"] == 120
    unknown = ModelResponse(parts=[], usage=RequestUsage(input_tokens=80, output_tokens=20))
    assert "cachedInputTokens" not in _token_metadata([first, unknown])["usage"]


@pytest.mark.parametrize("question", ["", "练习第二小节"])
def test_image_prompt_creates_tapping_exercise_and_survives_reload(client, question):
    url = ("data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwC"
           "AAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=")
    request = submit(question)
    parts = request["messages"][0]["parts"]
    if not question:
        parts.clear()
    gif = "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw=="
    parts[:0] = [
        {"type": "file", "mediaType": "image/png", "url": url},
        {"type": "file", "mediaType": "image/gif", "url": gif},
    ]
    response = client.post(CHAT_URL, json=request)
    conversation_id = saved_id(response)
    card = next(stream_events(response, "tool-output-available"))["output"]
    assert card["mode"] == "tapping" and card["fromScoreImage"] is True
    assert client.get(CONVERSATIONS_URL).json()[0]["title"] == (question or "谱图击拍练习")
    history = client.get(f"{CONVERSATIONS_URL}/{conversation_id}").json()["messages"]
    assert history[1]["parts"][0]["output"]["fromScoreImage"] is True
    first, second, *text = history[0]["parts"]
    assert [first["url"], second["url"]] == [url, gif]
    assert [first["mediaType"], second["mediaType"]] == ["image/png", "image/gif"]
    assert [part["text"] for part in text] == ([question] if question else [])


def test_chat_drops_external_attachments(client):
    request = submit("练习")
    external = "https://example.org/score.png"
    inline = "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw=="
    request["messages"][0]["parts"].extend([
        {"type": "file", "mediaType": "image/png", "url": external},
        {"type": "file", "mediaType": "image/gif", "url": inline},
    ])
    with pytest.warns(UserWarning, match="allowed_file_url_schemes"):
        conversation_id = saved_id(client.post(CHAT_URL, json=request))
    history = client.get(f"{CONVERSATIONS_URL}/{conversation_id}").json()
    assert [part["url"] for part in history["messages"][0]["parts"] if part["type"] == "file"] == [inline]


def test_invalid_chat_request(client):
    assert client.post(CHAT_URL, json=submit("问题", conversation_id="missing")).status_code == 404
    assert client.post(CHAT_URL, json=submit("问题", conversation_id="")).status_code == 422
    response = client.post(CHAT_URL, json={"trigger": "submit-message", "id": "new", "messages": [42]})
    assert response.status_code == 422
    assert client.get(CONVERSATIONS_URL).json() == []


def test_chat_without_key(monkeypatch):
    monkeypatch.delenv("DEEPSEEK_API_KEY", raising=False)
    with TestClient(create_app()) as client:
        assert client.post(CHAT_URL, json=submit("切分音")).status_code == 403
        response = client.post(CHAT_URL, headers={"Origin": "http://localhost:5173"}, json=submit("切分音"))
        assert response.status_code == 503
        assert response.json()["detail"]["code"] == "model_not_configured"


def test_rename_only_changes_title(client):
    conversation_id = saved_id(client.post(CHAT_URL, json=submit("原题")))
    url = f"{CONVERSATIONS_URL}/{conversation_id}"
    history = client.get(url).json()
    saved_id(client.post(CHAT_URL, json=submit("另一题")))
    summaries = client.get(CONVERSATIONS_URL).json()
    for title in ("   ", "长" * 41):
        assert client.patch(url, json={"title": title}).status_code == 422
    assert client.patch(url, json={"title": "  练习切分音  "}).status_code == 204
    summaries[1]["title"] = "练习切分音"
    assert client.get(CONVERSATIONS_URL).json() == summaries
    assert client.get(url).json() == history
    client.post(CHAT_URL, json={**submit("追问", "2", conversation_id), "pydanticAiEntryId": history["headId"]})
    assert client.get(CONVERSATIONS_URL).json() == summaries
    assert len(client.get(url).json()["messages"]) == 4


def test_delete_removes_only_selected_conversation(client):
    first_id = saved_id(client.post(CHAT_URL, json=submit("切分音")))
    second_id = saved_id(client.post(CHAT_URL, json=submit("休止符")))
    url = f"{CONVERSATIONS_URL}/{first_id}"
    assert client.delete(url, headers={"Origin": "https://other.example"}).status_code == 403
    assert client.get(url).status_code == 200
    assert client.delete(url).status_code == 204
    assert client.delete(url).status_code == 204
    assert client.get(url).status_code == 404
    assert client.patch(url, json={"title": "已删除"}).status_code == 404
    assert client.post(CHAT_URL, json=submit("追问", "2", first_id)).status_code == 404
    assert [item["id"] for item in client.get(CONVERSATIONS_URL).json()] == [second_id]
    assert client.get(f"{CONVERSATIONS_URL}/{second_id}").status_code == 200


def test_exercises_survive_follow_up_and_reload(client):
    first = client.post(CHAT_URL, json=submit("出一道击拍题"))
    conversation_id = saved_id(first)
    url = f"{CONVERSATIONS_URL}/{conversation_id}"
    second = client.post(CHAT_URL, json={
        **submit("出一道听写题", "2", conversation_id), "pydanticAiEntryId": client.get(url).json()["headId"],
    })
    assert saved_id(second) == conversation_id
    cards = [
        part for message in client.get(url).json()["messages"] for part in message["parts"]
        if part["type"] == "tool-create_rhythm_exercise"
    ]
    assert [card["output"]["mode"] for card in cards] == ["tapping", "dictation"]
    assert cards[0]["output"]["id"] != cards[1]["output"]["id"]
    assert cards[0]["output"]["name"] == "四分音符与休止符"
    assert cards[1]["output"]["name"] == "节奏听写"
    for card, response in zip(cards, [first, second], strict=True):
        assert card["state"] == "output-available"
        assert card["output"] == next(stream_events(response, "tool-output-available"))["output"]
        # 输入中省略的附点在校验后的结果中已有默认值。
        assert card["output"]["exercise"] == {
            "timeSignature": {"beats": 2, "beatType": 4},
            "measures": [
                {"elements": [{"kind": kind, "noteValue": "quarter", "dots": 0} for kind in ("note", "rest")]},
                {"elements": [{"kind": "note", "noteValue": "half", "dots": 0}]},
            ],
        }


def test_incomplete_measure_requires_correction(client):
    response = client.post(CHAT_URL, json=submit("先出一道缺拍的题"))
    conversation_id = saved_id(response)
    messages = client.get(f"{CONVERSATIONS_URL}/{conversation_id}").json()["messages"]
    assert "恰好 2 拍" in next(stream_events(response, "tool-input-error"))["errorText"]
    card, = [part for message in messages for part in message["parts"] if part.get("state") == "output-available"]
    result, = stream_events(response, "tool-output-available")
    assert result["output"] == card["output"]
    assert len(card["output"]["exercise"]["measures"][0]["elements"]) == 2


@pytest.mark.parametrize("bad_note", ["quarter", "note"])
def test_model_explains_invalid_score_after_one_correction(client, bad_note):
    can_generate = []
    explanation = "我生成的节奏有误。请指定要练的小节。"

    async def invalid_score(messages, info):
        can_generate.append(any(tool.name == "create_rhythm_exercise" for tool in info.function_tools))
        part = messages[-1].parts[0]
        if not can_generate[-1]:
            assert part.outcome == "retried" and part.tool_call_id == "bad_2"
            issue = part.content[0]
            if bad_note == "quarter":
                assert "第 2 小节" in issue["msg"] and "第 3 小节" in issue["msg"]
            else:
                assert issue["loc"][-1] == "noteValue"
            yield explanation
            return
        if part.content == "出一道击拍题" or (isinstance(part, ToolReturnPart) and part.outcome == "success"):
            async for chunk in respond(messages, info):
                yield chunk
            return
        values = ("half", bad_note if len(can_generate) > 1 else "whole", "whole")
        args = {
            "name": "读谱", "mode": "tapping",
            "exercise": {
                "timeSignature": {"beats": 2, "beatType": 4},
                "measures": [{"elements": [{"kind": "note", "noteValue": value}]} for value in values],
            },
        }
        yield {0: DeltaToolCall(name="create_rhythm_exercise", json_args=json.dumps(args), tool_call_id=f"bad_{len(can_generate)}")}

    models = MockAssistantModels(invalid_score)
    request = submit("把这个做成击拍练习")
    url = "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw=="
    request["messages"][0]["parts"].insert(0, {"type": "file", "mediaType": "image/gif", "url": url})
    client.app.dependency_overrides[get_assistant_models] = lambda: models
    response = client.post(CHAT_URL, json=request)
    assert can_generate == [True, True, False]
    assert not list(stream_events(response, "error"))
    assert not list(stream_events(response, "tool-output-available"))
    reply = "".join(event["delta"] for event in stream_events(response, "text-delta"))
    assert reply == explanation
    conversation_id = saved_id(response)
    history = client.get(f"{CONVERSATIONS_URL}/{conversation_id}").json()["messages"]
    assert history[0]["parts"][0]["url"] == url
    assert history[-1]["parts"][-1]["text"] == reply
    usage = history[-1]["metadata"]["usage"]
    entries = client.portal.call(client.app.state.resources.conversation_store.load_entries, conversation_id)
    assert usage["outputTokens"] == sum(e.message.usage.output_tokens for e in entries if isinstance(e.message, ModelResponse))
    assert next(stream_events(response, "message-metadata"))["messageMetadata"]["usage"] == usage
    follow_up = client.post(CHAT_URL, json=submit("出一道击拍题", "2", conversation_id))
    assert saved_id(follow_up) == conversation_id
    assert can_generate[3]
    assert next(stream_events(follow_up, "tool-output-available"))["output"]["mode"] == "tapping"


def generate_card(client, question, conversation_id="new", message_id="1"):
    response = client.post(CHAT_URL, json=submit(question, message_id, conversation_id))
    return saved_id(response), next(stream_events(response, "tool-output-available"))["output"]


def save_practice(client, card, attempts, updated_at, *, source="ai"):
    record = {
        "id": attempts[0]["id"], "source": source, "exerciseId": card["id"], "mode": card["mode"],
        "title": card["name"], "exercise": card["exercise"], "startedAt": updated_at,
        "updatedAt": updated_at, "attempts": attempts,
    }
    result = client.post("/api/local-data/records", json=record)
    assert result.status_code == 200, result.text
    return result.json()["id"]


def ask_about_practice(client, conversation_id, message_id, **args):
    question = "查询练习 " + json.dumps(args) if args else "我刚才练得怎么样？"
    response = client.post(CHAT_URL, json=submit(question, message_id, conversation_id))
    assert saved_id(response) == conversation_id
    history = client.get(f"{CONVERSATIONS_URL}/{conversation_id}")
    call, = stream_events(response, "tool-input-available")
    result, = stream_events(response, "tool-output-available")
    assert call["toolName"] == "get_practice_history" and call["input"] == args
    assert result["toolCallId"] == call["toolCallId"] and result["output"] == "[REDACTED]"
    restored, = [
        part for message in history.json()["messages"] for part in message["parts"]
        if part.get("toolCallId") == call["toolCallId"]
    ]
    assert restored["type"] == "tool-get_practice_history" and restored["state"] == "output-available"
    assert restored["output"] == "[REDACTED]"
    for payload in (response.text, history.text):
        assert "timingEvents" not in payload and "answerMeasures" not in payload
    # UI 隐藏原始记录，检查 Harness 保存的本轮工具结果。
    entries = client.portal.call(client.app.state.resources.conversation_store.load_entries, conversation_id)
    part, = [
        part for entry in entries if entry.message.run_id == entries[-1].message.run_id
        for part in entry.message.parts if isinstance(part, ToolReturnPart)
    ]
    assert part.tool_name == "get_practice_history" and part.outcome == "success"
    return part.content


def test_practice_history_is_scoped_to_successful_cards_after_restart():
    headers = {"Origin": "http://localhost:5173"}
    with TestClient(create_chat_app(), headers=headers) as client:
        conversation, card = generate_card(client, "先出一道缺拍的题")
        _, unplayed = generate_card(client, "出一道听写题", conversation, "2")
        other, _ = generate_card(client, "出一道击拍题")
        attempts = [{
            "id": f"tap-{i}", "completedAt": f"2026-10-01T00:00:{i:02}Z", "bpm": 60,
            "timingWindows": {"perfectMs": 40, "hitMs": 100}, "passed": False,
            "targetCount": 2, "hitCount": 1, "missCount": 1, "wrongTapCount": 0,
            "details": {"stopped": False, "timingEvents": [
                {"kind": "hit", "targetIndex": 0, "eventIndex": 0, "grade": "early",
                 "tapOffsetMs": -51, "errorMs": -51},
                {"kind": "miss", "targetIndex": 1, "eventIndex": 2},
            ]},
        } for i in range(21)]
        save_practice(client, card, attempts, attempts[-1]["completedAt"])
        with client.app.state.resources.engine.begin() as db:
            db.execute(text("UPDATE practice_attempts SET details = json_set(details, '$.debug', 'private')"))

    with TestClient(create_chat_app(), headers=headers) as client:
        latest = ask_about_practice(client, conversation, "3")
        assert latest["record"]["exerciseId"] == card["id"]
        assert latest["total"] == 21 and latest["pages"] == 2
        assert latest["attempts"] == attempts[1:]
        archive = client.get(f"/api/local-data/records/{latest['record']['id']}?page_size=20").json()
        assert archive == latest
        earlier = ask_about_practice(client, conversation, "4", exercise_id=card["id"], page=2)
        assert earlier["attempts"] == attempts[:1]
        assert ask_about_practice(client, conversation, "5", exercise_id=unplayed["id"]) is None
        assert ask_about_practice(client, other, "2", exercise_id=card["id"]) is None
        assert ask_about_practice(client, other, "3") is None


def test_practice_history_follows_latest_activity_and_ignores_copies(client):
    conversation, a = generate_card(client, "出一道听写题")
    _, b = generate_card(client, "出一道听写题", conversation, "2")
    attempt = {
        "id": "a", "startedAt": "2026-10-01T00:00:00Z", "completedAt": None, "viewedAnswer": False,
        "answerMeasures": [[], []], "measures": [
            {"questionPlayCount": 1, "verificationCount": 0, "verdict": "unchecked"} for _ in range(2)
        ],
    }
    record_id = save_practice(client, a, [attempt], attempt["startedAt"])
    save_practice(client, b, [{**attempt, "id": "b"}], "2026-10-01T00:01:00Z")
    save_practice(client, a, [{**attempt, "id": "copy"}], "2026-10-01T00:05:00Z", source="custom")
    different_score = {**a["exercise"], "measures": list(reversed(a["exercise"]["measures"]))}
    save_practice(client, {**a, "exercise": different_score}, [{**attempt, "id": "other"}], "2026-10-01T00:06:00Z")
    assert ask_about_practice(client, conversation, "3")["record"]["exerciseId"] == b["id"]
    attempt["viewedAnswer"] = True
    url = f"/api/local-data/records/{record_id}"
    assert client.put(f"{url}/attempts/a", json={
        "attempt": attempt, "title": a["name"], "updatedAt": "2026-10-01T00:02:00Z",
    }).is_success
    assert ask_about_practice(client, conversation, "4")["attempts"] == [attempt]
    assert client.delete(url).is_success
    assert ask_about_practice(client, conversation, "5", exercise_id=a["id"]) is None


def test_invalid_stored_attempt_is_not_sent_to_model_or_browser(client):
    conversation, card = generate_card(client, "出一道听写题")
    now = "2026-10-01T00:00:00Z"
    attempt = {
        "id": "broken", "startedAt": now, "completedAt": None, "viewedAnswer": False,
        "measures": [{"questionPlayCount": 1, "verificationCount": 0, "verdict": "unchecked"}] * 2,
    }
    record_id = save_practice(client, card, [attempt], now)
    with client.app.state.resources.engine.begin() as db:
        db.execute(text("UPDATE practice_attempts SET details = json_set(details, '$.measures[0].verdict', 'private')"))
    archive = client.get(f"/api/local-data/records/{record_id}")
    assert archive.status_code == 500 and "private" not in archive.text
    response = client.post(CHAT_URL, json=submit("我刚才练得怎么样？", "2", conversation))
    assert "练习记录读取失败" in response.text
    entries = client.portal.call(client.app.state.resources.conversation_store.load_entries, conversation)
    result = [part for entry in entries for part in entry.message.parts if isinstance(part, ToolReturnPart)][-1]
    assert result.outcome == "failed" and "private" not in str(result.content)


def test_practice_read_failure_is_distinct_from_no_history(client, monkeypatch):
    def unavailable(*args, **kwargs):
        raise SQLAlchemyError("private database error")

    conversation, _ = generate_card(client, "出一道击拍题")
    monkeypatch.setattr("assistant.agent.latest_practice_history", unavailable)
    response = client.post(CHAT_URL, json=submit("我刚才练得怎么样？", "2", conversation))
    assert saved_id(response) == conversation
    assert "练习记录读取失败" in response.text
    error, = stream_events(response, "tool-output-error")
    assert error["errorText"] == "[REDACTED]"
    history = client.get(f"{CONVERSATIONS_URL}/{conversation}").json()
    query, = [part for m in history["messages"] for part in m["parts"] if part["type"] == "tool-get_practice_history"]
    assert query["state"] == "output-error" and query["errorText"] == "[REDACTED]"
    assert "private database error" not in response.text


def test_tool_schema_describes_score_to_model():
    schema = Tool(create_rhythm_exercise).tool_def.parameters_json_schema

    def resolve(node):
        return schema["$defs"][node["$ref"].split("/")[-1]] if "$ref" in node else node

    assert set(schema["properties"]) == {"name", "mode", "exercise", "fromScoreImage"}
    assert schema["additionalProperties"] is False
    score = resolve(schema["properties"]["exercise"])
    assert set(score["required"]) == {"timeSignature", "measures"}
    bars = score["properties"]["measures"]
    assert (bars["minItems"], bars["maxItems"]) == (1, 64)
    event = resolve(bars["items"])["properties"]["elements"]["items"]
    assert {resolve(option)["properties"]["kind"]["const"] for option in event["oneOf"]} == {
        "note", "rest", "triplet",
    }
