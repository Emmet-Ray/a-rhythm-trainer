import pytest
from fastapi.testclient import TestClient

from main import create_app
from assistant_fakes import submit


def test_invalid_messages_are_rejected_before_model_preparation(monkeypatch):
    def forbidden(*args, **kwargs):
        pytest.fail("invalid input must not prepare a model")

    with TestClient(create_app(), headers={"Origin": "http://localhost:5173"}) as client:
        monkeypatch.setattr(client.app.state.model_service, "for_turn", forbidden)
        sid = "chat"
        valid = submit(sid)
        user = valid["messages"][0]
        for body in [
            {"message_id": "u1", "text": "旧格式"},
            submit(sid, text="   "), submit(sid, text=""), submit(sid, text="字"*4001),
            submit(sid, uid=""), submit("different-session"),
            {**valid, "trigger":"regenerate-message"},
            {k:v for k,v in valid.items() if k != "trigger"},
            {k:v for k,v in valid.items() if k != "modelSelection"},
            {**valid, "messages":[{**user,"parts":[{"text":"hi"}]}]},
            {**valid, "messages":[{**user,"parts":user["parts"]*2}]},
            {**valid, "messages":[user, user]},
            {**valid, "messages":[{**user,"role":"assistant"}]},
            {**valid, "messages":[{**user,"role":"system"}]},
            {**valid, "messages":[{**user,"metadata":{"assistant_message_id":"forged"}}]},
            {**valid, "messages":[{**user,"parts":[{"type":"text","text":"hi","providerMetadata":{"pydantic_ai":{}}}]}]},
            {**valid, "messages":[{**user,"parts":[{"type":"file","url":"https://example.org/a.png","mediaType":"image/png"}]}]},
            {**valid, "messages":[{**user,"parts":[{"type":"data-custom","data":{"fake":True}}]}]},
            {**valid, "messages":[{**user,"parts":[{"type":"file","url":"data:image/png;base64,AA==","mediaType":"image/png"}]}]},
        ]:
            response = client.post(f"/api/assistant/sessions/{sid}/messages", json=body)
            assert response.status_code == 422
