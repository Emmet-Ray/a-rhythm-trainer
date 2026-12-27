"""连接保存、OAuth 生命周期和凭证隔离；全部使用临时目录和模拟供应商。"""

import asyncio
import json
import time
from concurrent.futures import ThreadPoolExecutor
from urllib.parse import parse_qs, urlsplit

import httpx2 as httpx
import jwt
import pytest
from assistant_fakes import consume, post, temporary_store
from cryptography.hazmat.primitives.asymmetric import rsa
from fastapi.testclient import TestClient
from test_assistant_model import mock_upstream, upstream

from assistant.models import ModelConnectionError, ModelSelection, ModelService
from main import create_app


@pytest.fixture
def connections(tmp_path):
    return ModelService(tmp_path / "connections.json")


def catalog_response(url, **kwargs):
    assert kwargs["headers"]["Authorization"] == "Bearer secret-key"
    return httpx.Response(200, json={"data": [{"id": "deepseek-flash"}]}, request=httpx.Request("GET", url))


def test_key_selection_and_explicit_refresh(assistant_client, monkeypatch):
    calls = []

    def catalog(url, **kwargs):
        calls.append(url)
        return catalog_response(url, **kwargs)

    monkeypatch.setattr(httpx, "get", catalog)
    client = assistant_client
    root = "/api/model-connections"
    key = root + "/deepseek/key"
    data = client.put(key, json={"key": "secret-key"}).json()
    assert "provider" not in data and "model" not in data["deepseek"]
    assert "catalog_updated_at" not in data["deepseek"]
    path = client.app.state.model_service.storage.path
    assert path.stat().st_mode & 0o777 == 0o600
    assert ModelService(path).get_connections() == client.get(root).json()
    saved = path.read_bytes()
    choice = ModelSelection(provider="deepseek", model="deepseek-flash")
    chat = "/api/assistant/sessions/pinned"
    assert "data-conversation-saved" in post(client, chat, selection=choice).text
    assert client.put(chat + "/model", json=choice.model_dump()).json() == {"model_selection": choice.model_dump()}
    assert len(calls) == 1 and saved == path.read_bytes()
    assert client.post(root + "/deepseek/models").status_code == 200
    assert len(calls) == 2
    assert not client.delete(key).json()["deepseek"]["configured"]
    assert post(client, chat, "u2").status_code == 503
    assert client.get(chat).json()["model_selection"] == choice.model_dump()


def test_settings_api_rejects_foreign_origin_and_does_not_return_secrets(monkeypatch):
    monkeypatch.setattr(httpx, "get", catalog_response)
    with TestClient(create_app(), headers={"Origin": "http://localhost:5173"}) as client:
        response = client.put(
            "/api/model-connections/deepseek/key",
            json={"key": "secret-key"},
            headers={"Origin": "https://evil.example"},
        )
        assert response.status_code == 403
        response = client.put("/api/model-connections/deepseek/key", json={"key": "secret-key"})
        assert response.status_code == 200 and "secret-key" not in response.text
        assert response.headers["cache-control"] == "no-store"
        settings = response.json()
        assert settings["deepseek"]["name"] == "DeepSeek" and settings["deepseek"]["auth"] == "api_key"
        assert settings["chatgpt"]["name"] == "ChatGPT" and settings["chatgpt"]["auth"] == "oauth"
        login = client.post(
            "/api/model-connections/chatgpt/authorize", headers={"Origin": "http://localhost:8080"}
        )
        state = parse_qs(urlsplit(login.json()["url"]).query)["state"][0]
        cancelled = client.get(
            "/auth/callback", params={"state": state, "error": "denied"}, follow_redirects=False
        )
        assert cancelled.status_code == 303
        assert parse_qs(urlsplit(cancelled.headers["location"]).query) == {
            "provider": ["chatgpt"],
            "category": ["models"],
            "authorization": ["cancelled"],
        }
        invalid = client.get("/auth/callback?state=invalid&code=secret-code")
        assert invalid.status_code == 400 and invalid.headers["content-type"].startswith("text/html")
        assert "返回模型服务设置" in invalid.text and "secret-code" not in invalid.text
        assert invalid.headers["cache-control"] == "no-store"
        assert invalid.headers["referrer-policy"] == "no-referrer"
        assert client.delete("/api/model-connections/deepseek/key").json()["deepseek"]["configured"] is False


def test_authorization_requires_http_loopback_even_for_allowed_origin(monkeypatch):
    origin = "https://localhost:8080"
    monkeypatch.setenv("ALLOWED_ORIGINS", origin)
    with TestClient(create_app(), headers={"Origin": origin}) as client:
        response = client.post("/api/model-connections/chatgpt/authorize")
        assert response.status_code == 400
        assert "http://localhost" in response.json()["detail"]


def test_switching_services_keeps_tool_history_without_foreign_reasoning(connections, monkeypatch):
    from assistant.models.providers import chatgpt, deepseek

    with connections.storage.edit() as state:
        state["chatgpt"].update(CREDENTIALS, models=[{"id": "gpt-test"}])
        state["deepseek"].update(key="key", models=[{"id": "deepseek-flash"}])
    args = {
        "title": "练习",
        "description": "四拍",
        "exercise": {
            "timeSignature": {"beats": 4, "beatType": 4},
            "measures": [{"elements": [{"kind": "note", "noteValue": "whole"}]}],
        },
    }

    def answer(text):
        return {
            "id": "msg",
            "type": "message",
            "status": "completed",
            "role": "assistant",
            "content": [{"type": "output_text", "text": text, "annotations": []}],
        }

    async def scenario():
        calls = []

        def handler(request):
            body = json.loads(request.content)
            calls.append(body)
            assert body["parallel_tool_calls"] is False
            if len(calls) == 1:
                return upstream(
                    [
                        {
                            "id": "rs",
                            "type": "reasoning",
                            "summary": [],
                            "content": [{"type": "reasoning_text", "text": "private planning"}],
                        },
                        {
                            "id": "fc",
                            "type": "function_call",
                            "call_id": "call",
                            "name": "propose_rhythm_exercise",
                            "arguments": json.dumps(args),
                            "status": "completed",
                        },
                    ]
                )
            if len(calls) >= 3:
                if len(calls) == 3:
                    assert "private planning" not in json.dumps(body)
                if len(calls) == 4:
                    assert "private planning" in json.dumps(body)
                assert any(i.get("type") == "function_call_output" for i in body["input"])
                prior = next(i for i in body["input"] if i.get("type") == "function_call")
                if len(calls) == 3:
                    assert body["tools"][0]["type"] == "namespace"
                    assert body["stream"] and body["store"] is False
                    assert prior["namespace"] == "rhythm_trainer"
                if len(calls) == 4:
                    assert "namespace" not in prior
            return upstream([answer("4/4拍")], "r" + str(len(calls)))

        mock_upstream(monkeypatch, handler)
        store = temporary_store()
        sid = "test"
        for i, provider in enumerate([deepseek, chatgpt, deepseek]):
            selection = ModelSelection(
                provider=provider.ID, model="gpt-test" if provider is chatgpt else "deepseek-flash"
            )
            async with connections.for_turn(selection) as turn:
                stream = await consume(
                    store, sid, turn.model, str(i), "出题" if i == 0 else "什么拍号", selection=selection
                )
                assert "data-conversation-saved" in stream
        store.close()

    asyncio.run(scenario())


def test_network_failure_is_not_reported_as_revoked_authorization(connections, monkeypatch):
    monkeypatch.setattr(httpx, "get", catalog_response)
    connections.configure_api_key("deepseek", "secret-key")
    monkeypatch.setattr(httpx, "get", lambda url, **kwargs: httpx.Response(503, request=httpx.Request("GET", url)))
    with pytest.raises(ModelConnectionError):
        asyncio.run(connections.refresh_catalog("deepseek"))
    assert not connections.get_connections()["deepseek"]["needs_authorization"]
    monkeypatch.setattr(httpx, "get", lambda url, **kwargs: httpx.Response(401, request=httpx.Request("GET", url)))
    with pytest.raises(ModelConnectionError):
        asyncio.run(connections.refresh_catalog("deepseek"))
    assert connections.get_connections()["deepseek"]["needs_authorization"]
    monkeypatch.setattr(httpx, "get", catalog_response)
    assert not connections.configure_api_key("deepseek", "secret-key")["deepseek"]["needs_authorization"]


def test_late_catalog_cannot_mark_replacement_key_invalid(connections, monkeypatch):
    from threading import Event

    entered, release = Event(), Event()
    monkeypatch.setattr(httpx, "get", catalog_response)
    connections.configure_api_key("deepseek", "secret-key")

    def remote(url, **kwargs):
        if kwargs["headers"]["Authorization"] == "Bearer secret-key":
            entered.set()
            assert release.wait(5)
            return httpx.Response(401, request=httpx.Request("GET", url))
        return httpx.Response(200, json={"data": [{"id": "replacement-model"}]}, request=httpx.Request("GET", url))

    monkeypatch.setattr(httpx, "get", remote)
    with ThreadPoolExecutor(max_workers=2) as pool:
        old = pool.submit(asyncio.run, connections.refresh_catalog("deepseek"))
        try:
            assert entered.wait(2)
            pool.submit(connections.configure_api_key, "deepseek", "replacement-key").result(timeout=1)
        finally:
            release.set()
        with pytest.raises(ModelConnectionError):
            old.result(timeout=2)
    current = connections.get_connections()["deepseek"]
    assert current["configured"] and not current["needs_authorization"]
    assert current["models"][0]["id"] == "replacement-model"


def test_key_routes_reject_oauth_and_unknown_providers(monkeypatch):
    def forbidden(*args, **kwargs):
        pytest.fail("invalid provider must not call the catalog")

    monkeypatch.setattr(httpx, "get", forbidden)
    with TestClient(create_app(), headers={"Origin": "http://localhost:5173"}) as client:
        for name, status in (("chatgpt", 400), ("unregistered", 422)):
            endpoint = f"/api/model-connections/{name}/key"
            response = client.put(endpoint, json={"key": "secret-test"})
            assert response.status_code == status
            assert "secret-test" not in response.text
            assert client.delete(endpoint).status_code == status
        assert not client.app.state.model_service.storage.path.exists()


def test_invalid_catalog_cannot_replace_working_key(connections, monkeypatch):
    monkeypatch.setattr(httpx, "get", catalog_response)
    connections.configure_api_key("deepseek", "secret-key")
    previous = connections.storage.path.read_bytes()

    def invalid_catalog(url, **kwargs):
        return httpx.Response(200, json={"data": [{"id": None}]}, request=httpx.Request("GET", url))

    monkeypatch.setattr(httpx, "get", invalid_catalog)
    with pytest.raises(ModelConnectionError):
        connections.configure_api_key("deepseek", "other-key")
    assert connections.storage.path.read_bytes() == previous
    assert connections.get_connections()["deepseek"]["configured"]


def test_unregistered_provider_keeps_history_readable_and_allows_reselection(
    assistant_client, configured_assistant, monkeypatch
):
    from assistant.models.providers import PROVIDERS

    client = assistant_client
    path = "/api/assistant/sessions/retired"
    retired = {"provider": "zhipu", "model": "glm-5.4"}
    with client.app.state.model_service.storage.edit() as state:
        state["zhipu"].update(key="test", models=[{"id": retired["model"]}])
    post(client, path)
    assert client.put(path + "/model", json=retired).status_code == 200
    monkeypatch.delitem(PROVIDERS, "zhipu")
    history = client.get(path).json()
    assert history["model_selection"] == retired and len(history["messages"]) == 2
    assert client.put(path + "/model", json=retired).status_code == 422
    assert post(client, path, "u2").status_code == 503
    assert client.put(path + "/model", json=configured_assistant.model_dump()).status_code == 200
    assert "data-conversation-saved" in post(client, path, "u2").text
    assert len(client.get(path).json()["messages"]) == 4


CREDENTIALS = dict(
    client_id="client", access_token="old", refresh_token="refresh", scope="chatgpt.tokens.use.direct"
)
CATALOG = {
    "models": [
        {"slug": "gpt-test", "display_name": "Test", "visibility": "list", "input_modalities": ["image"]},
        {"slug": "hidden", "display_name": "Hidden", "visibility": "hide"},
    ]
}


@pytest.mark.parametrize(
    "outcome", ["success", "wrong-account", "wrong-key", "catalog-error", "cancelled", "declined"]
)
def test_sign_in_and_replay(assistant_client, monkeypatch, outcome):
    client = assistant_client
    service = client.app.state.model_service
    if outcome == "wrong-account":
        with service.storage.edit() as state:
            state["chatgpt"].update(subject="account", client_id="client")
    start = "/api/model-connections/chatgpt/authorize"
    url = client.post(start).json()["url"]
    params = parse_qs(urlsplit(url).query)
    assert params["redirect_uri"] == ["http://127.0.0.1:5173/auth/callback"]
    callback = {"state": params["state"][0], "code": "test-code", "client_id": "client"}
    private = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    key = rsa.generate_private_key(public_exponent=65537, key_size=2048) if outcome == "wrong-key" else private
    monkeypatch.setattr(
        jwt.PyJWKClient, "get_signing_key_from_jwt", lambda *_: type("Key", (), {"key": key.public_key()})()
    )
    token = jwt.encode(
        {
            "iss": "https://auth.openai.com",
            "sub": "other" if outcome == "wrong-account" else "account",
            "aud": "client",
            "nonce": params["nonce"][0],
            "exp": time.time() + 3600,
        },
        private,
        algorithm="RS256",
    )

    async def handle(req):
        if req.url.path.endswith("/token"):
            if outcome == "cancelled":
                await service.chatgpt.disconnect()
            scope = "openid" if outcome == "declined" else CREDENTIALS["scope"]
            return httpx.Response(200, json={**CREDENTIALS, "id_token": token, "scope": scope})
        assert req.url.path == "/v1/models" and req.headers["Authorization"] == "Bearer old"
        return httpx.Response(200, json={} if outcome == "catalog-error" else CATALOG)

    mock_upstream(monkeypatch, handle)
    assert client.get("/auth/callback?state=bad").status_code == 400
    result = client.get("/auth/callback", params=callback, follow_redirects=False)
    assert client.get("/auth/callback", params=callback).status_code == 400
    public = ModelService(service.storage.path).get_connections()["chatgpt"]
    assert token not in json.dumps(public)
    if outcome in ("success", "catalog-error"):
        assert result.status_code == 303 and result.headers["location"].endswith("authorization=" + outcome)
        assert public["configured"]
        assert public["models"] == (
            [] if outcome == "catalog-error" else [{"id": "gpt-test", "name": "Test", "supports_images": True}]
        )
        assert "id_token_hint" in client.post(start).json()["url"]
    else:
        assert result.status_code == 400 and not public["configured"]


def test_parallel_refresh_rotates_once_and_preserves_scope(connections, monkeypatch):
    with connections.storage.edit() as state:
        state["chatgpt"].update(CREDENTIALS)
    rotations = []

    async def handle(request):
        if request.url.path.endswith("/token"):
            rotations.append(1)
            await asyncio.sleep(0.03)
            return httpx.Response(200, json={"access_token": "new", "refresh_token": "rotated"})
        if request.headers["authorization"] == "Bearer old":
            return httpx.Response(401, json={})
        assert request.headers["authorization"] == "Bearer new"
        return httpx.Response(200, json=CATALOG)

    mock_upstream(monkeypatch, handle)

    async def run():
        await asyncio.gather(*(connections.refresh_catalog("chatgpt") for _ in range(2)))

    asyncio.run(run())
    stored = connections.storage.read()["chatgpt"]
    assert rotations == [1] and stored["refresh_token"] == "rotated"
    assert stored["scope"] == CREDENTIALS["scope"]


def test_disconnect_during_refresh_cannot_restore_credentials(connections, monkeypatch):
    with connections.storage.edit() as state:
        state["chatgpt"].update(CREDENTIALS, generation="first")

    async def handle(request):
        if request.url.path.endswith("/token"):
            assert not await connections.chatgpt.disconnect()
            return httpx.Response(200, json={"access_token": "late", "refresh_token": "late"})
        return httpx.Response(401, json={})

    mock_upstream(monkeypatch, handle)
    with pytest.raises(ModelConnectionError):
        asyncio.run(connections.refresh_catalog("chatgpt"))
    assert not connections.get_connections()["chatgpt"]["configured"]
    stored = connections.storage.read()["chatgpt"]
    assert "refresh_token" not in stored and stored["client_id"] == "client"


@pytest.mark.parametrize("status", [400, 503])
def test_only_rejected_refresh_grant_invalidates_connection(connections, monkeypatch, status):
    with connections.storage.edit() as state:
        state["chatgpt"].update(CREDENTIALS, models=[{"id": "saved"}])

    def handle(request):
        if request.url.path.endswith("/token"):
            return httpx.Response(status, json={"error": "invalid_grant", "error_description": "private"})
        return httpx.Response(401, json={})

    mock_upstream(monkeypatch, handle)
    with pytest.raises(ModelConnectionError) as error:
        asyncio.run(connections.refresh_catalog("chatgpt"))
    assert "private" not in str(error.value)
    public = connections.get_connections()["chatgpt"]
    assert public["needs_authorization"] == (status == 400)
    assert public["models"][0]["id"] == "saved"
