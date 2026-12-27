import asyncio
import json

import pytest
from fastapi.testclient import TestClient
from pydantic_ai import Tool, ToolReturnPart
from pydantic_ai.models.function import DeltaToolCall, FunctionModel

from api.assistant import get_rhythm_agent
from assistant import create_rhythm_agent, create_rhythm_exercise
from main import create_app

CHAT_URL = "/api/assistant/chat"
CONVERSATIONS_URL = "/api/assistant/conversations"


async def respond(messages, info):
    part = messages[-1].parts[-1]
    if isinstance(part, ToolReturnPart) and part.outcome == "success":
        if part.tool_call_id == "fail_after_tool":
            raise RuntimeError("private provider error")
        yield "练习已准备好。"
        return
    question = "出一道击拍题" if isinstance(part, ToolReturnPart) else part.content
    if question in ("出一道击拍题", "出一道听写题", "先出一道缺拍的题", "出题后模拟失败"):
        args = {
            "mode": "dictation" if "听写" in question else "tapping",
            "name": "四分音符与休止符",
            "exercise": {
                "timeSignature": {"beats": 2, "beatType": 4},
                "measures": [
                    {"elements": [{"kind": kind, "noteValue": "quarter"} for kind in ("note", "rest")]},
                    {"elements": [{"kind": "note", "noteValue": "half"}]},
                ],
            },
        }
        if question == "先出一道缺拍的题":
            args["exercise"]["measures"][0]["elements"].pop()
        call_id = "fail_after_tool" if question == "出题后模拟失败" else f"call_{len(messages)}"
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
        yield messages[0].parts[0].content


def create_chat_app():
    app = create_app()
    agent = create_rhythm_agent(FunctionModel(stream_function=respond))
    app.dependency_overrides[get_rhythm_agent] = lambda: agent
    return app


@pytest.fixture
def client():
    with TestClient(create_chat_app(), headers={"Origin": "http://localhost:5173"}) as value:
        yield value


def submit(text, message_id="1", conversation_id="new"):
    return {"trigger": "submit-message", "id": conversation_id, "messages": [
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


def test_invalid_chat_request(client):
    assert client.post(CHAT_URL, json=submit("问题", conversation_id="missing")).status_code == 404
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


def test_tool_schema_describes_score_to_model():
    schema = Tool(create_rhythm_exercise).tool_def.parameters_json_schema

    def resolve(node):
        return schema["$defs"][node["$ref"].split("/")[-1]] if "$ref" in node else node

    assert set(schema["properties"]) == {"name", "mode", "exercise"}
    assert schema["additionalProperties"] is False
    score = resolve(schema["properties"]["exercise"])
    assert set(score["required"]) == {"timeSignature", "measures"}
    bars = score["properties"]["measures"]
    assert (bars["minItems"], bars["maxItems"]) == (1, 64)
    event = resolve(bars["items"])["properties"]["elements"]["items"]
    assert {resolve(option)["properties"]["kind"]["const"] for option in event["oneOf"]} == {
        "note", "rest", "triplet",
    }
