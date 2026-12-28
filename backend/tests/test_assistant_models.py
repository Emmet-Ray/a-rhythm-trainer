import asyncio
import json
import os
from concurrent.futures import ThreadPoolExecutor
from threading import Event

import httpx2
import pytest
from dotenv import dotenv_values
from fastapi.testclient import TestClient
from pydantic_ai.providers.openai_codex import CredentialsRefreshError

from main import create_app
from tests.test_chat import CHAT_URL, CODEX, CONVERSATIONS_URL, FLASH, PRO, create_chat_app, saved_id, stream_events, submit

MODELS = "/api/assistant/models"
DEEPSEEK = MODELS + "/deepseek"
ORIGIN = {"Origin": "http://localhost:5173"}


@pytest.fixture(autouse=True)
def catalogs(monkeypatch):
    responses = {
        "api.deepseek.com": {"data": [
            {"id": "deepseek-flash", "input_modalities": ["text", "image"]},
            {"id": "deepseek-v4-pro", "input_modalities": ["text"]},
        ]},
        "chatgpt.com": {"models": [
            {"slug": "gpt-5.4", "context_window": 272000, "visibility": "list", "input_modalities": ["text", "image"]},
            {"slug": "hidden", "visibility": "hide"},
        ]},
    }

    async def send(self, request, **kwargs):
        assert request.url.path.endswith("/models")
        if request.url.host == "chatgpt.com":
            assert request.url.params["client_version"]
        data = responses[request.url.host]
        return httpx2.Response(200 if data else 503, json=data or {"error": "private error"}, request=request)

    monkeypatch.setattr(httpx2.AsyncClient, "send", send)
    return responses


@pytest.mark.parametrize("mounted", [False, True])
def test_deepseek_settings_persist_privately_and_clear(tmp_path, monkeypatch, mounted):
    env = tmp_path / ".env"
    other = "# deployment\nHTTP_PORT=8082\nOTHER='multi\nline'\n"
    env.write_text(other)
    env.chmod(0o600)
    if mounted:
        monkeypatch.setattr(type(env), "is_mount", lambda path: path == env)
    inode = env.stat().st_ino
    key = "sk-private-value"
    with TestClient(create_app()) as client:
        assert client.get(MODELS).json()["models"] == []
        assert client.put(DEEPSEEK, json={"apiKey": key}).status_code == 403
        client.headers.update(ORIGIN)
        for invalid in ["", "   ", key + "\nOTHER=x", {"secret": key}]:
            response = client.put(DEEPSEEK, json={"apiKey": invalid})
            assert response.status_code == 422 and key not in response.text
        assert env.read_text() == other
        for value in ["sk-first", key]:
            response = client.put(DEEPSEEK, json={"apiKey": value})
            assert response.is_success and value not in response.text
            assert response.json()["deepSeekKeySource"] == "file"
            assert dotenv_values(env)["DEEPSEEK_API_KEY"] == value
            assert "DEEPSEEK_API_KEY" not in os.environ
        assert env.stat().st_mode & 0o077 == 0
        assert env.read_text().count("DEEPSEEK_API_KEY=") == 1

    with TestClient(create_app(), headers=ORIGIN) as client:
        response = client.get(MODELS)
        assert key not in response.text
        assert {m["id"]: m["supportsImages"] for m in response.json()["models"]} == {FLASH: True, PRO: False}
        assert client.put(DEEPSEEK, json={"apiKey": None}).json()["models"] == []
        assert env.read_text().startswith(other) and key not in env.read_text()
        if mounted:
            assert env.stat().st_ino == inode

    with TestClient(create_app()) as client:
        assert client.get(MODELS).json()["deepSeekKeySource"] is None


def test_failed_env_write_keeps_current_models(tmp_path, monkeypatch):
    monkeypatch.setenv("DEEPSEEK_API_KEY", "sk-from-environment")
    monkeypatch.setenv("RHYTHM_ENV_FILE", str(tmp_path / "missing" / ".env"))
    with TestClient(create_app(), headers=ORIGIN) as client:
        response = client.put(DEEPSEEK, json={"apiKey": "sk-not-saved"})
        assert response.status_code == 503 and "sk-not-saved" not in response.text
        assert response.json()["detail"]["code"] == "key_write_failed"
        assert client.get(MODELS).json()["deepSeekKeySource"] == "environment"


def test_environment_key_and_codex_cli_are_independent(tmp_path, monkeypatch):
    monkeypatch.setenv("DEEPSEEK_API_KEY", "sk-from-environment")
    auth = tmp_path / "auth.json"
    auth.write_text("invalid")
    with TestClient(create_app(), headers=ORIGIN) as client:
        assert [m["id"] for m in client.get(MODELS).json()["models"]] == [FLASH, PRO]
        assert client.post(CHAT_URL, json={**submit("hi"), "model": CODEX}).status_code == 503
        for invalid in ["test", ":missing", "deepseek:", "deepseek: ", None]:
            assert client.post(CHAT_URL, json={**submit("hi"), "model": invalid}).status_code == 422
        assert client.post(CHAT_URL, json={**submit("hi"), "model": "other:model"}).status_code == 503
        client.put(DEEPSEEK, json={"apiKey": "sk-override"})
        assert client.put(DEEPSEEK, json={"apiKey": None}).json()["deepSeekKeySource"] == "environment"
        assert os.environ["DEEPSEEK_API_KEY"] == "sk-from-environment"

    credentials = json.dumps({"tokens": dict.fromkeys(["access_token", "refresh_token", "account_id"], "private-test")})
    auth.write_text(credentials)
    monkeypatch.delenv("DEEPSEEK_API_KEY")
    with TestClient(create_app()) as client:
        response = client.get(MODELS)
        assert "private-test" not in response.text
        assert [m["id"] for m in response.json()["models"]] == [CODEX]
        assert response.json()["models"][0]["contextWindow"] == 272000
    assert auth.read_text() == credentials


def test_switch_model_only_after_saved_reply():
    with TestClient(create_chat_app(), headers=ORIGIN) as client:
        first = saved_id(client.post(CHAT_URL, json=submit("切分音")))
        url = f"{CONVERSATIONS_URL}/{first}"
        response = client.post(CHAT_URL, json={**submit("模拟失败", "2", first), "model": PRO})
        assert "private provider error" not in response.text
        assert client.get(url).json()["messages"][-1]["metadata"]["model"] == FLASH
        response = client.post(CHAT_URL, json={**submit("再次解释", "3", first), "model": CODEX})
        assert saved_id(response) == first
        assert client.get(url).json()["messages"][-1]["metadata"]["model"] == CODEX


def test_codex_refresh_failure_is_safe_in_settings_and_chat(tmp_path, monkeypatch):
    (tmp_path / "auth.json").write_text(json.dumps({
        "tokens": dict.fromkeys(["access_token", "refresh_token", "account_id"], "mock"),
    }))

    async def send(self, request, **kwargs):
        raise CredentialsRefreshError("private token error")

    monkeypatch.setattr(httpx2.AsyncClient, "send", send)
    with TestClient(create_app(), headers=ORIGIN) as client:
        catalog = client.get(MODELS)
        assert catalog.json()["providers"] == {"openai-codex": "codex_refresh_failed"}
        response = client.post(CHAT_URL, json={**submit("hi"), "model": CODEX})
        error, = stream_events(response, "error")
        assert error["errorText"] == "codex_refresh_failed"
        assert "private" not in catalog.text + response.text


def test_model_list_reuses_successful_requests_until_refresh_or_key_change(monkeypatch):
    monkeypatch.setenv("DEEPSEEK_API_KEY", "sk-test")
    authorizations = []

    async def send(self, request, **kwargs):
        authorizations.append(request.headers["authorization"])
        return httpx2.Response(200, json={"data": [{"id": f"model-{len(authorizations)}"}]}, request=request)

    monkeypatch.setattr(httpx2.AsyncClient, "send", send)
    with TestClient(create_app(), headers=ORIGIN) as client:
        def check_cached(response, index):
            data = response.json()
            assert data["models"][0]["id"] == f"deepseek:model-{index}"
            assert client.get(MODELS).json() == data

        check_cached(client.get(MODELS), 1)
        check_cached(client.get(MODELS, params={"refresh": True}), 2)
        check_cached(client.put(DEEPSEEK, json={"apiKey": "sk-other"}), 3)
        check_cached(client.put(DEEPSEEK, json={"apiKey": None}), 4)
        assert authorizations == ["Bearer sk-test", "Bearer sk-test", "Bearer sk-other", "Bearer sk-test"]


def test_context_window_prefers_catalog_then_model_profile(monkeypatch, catalogs):
    monkeypatch.setenv("DEEPSEEK_API_KEY", "sk-test")
    catalogs["api.deepseek.com"]["data"] = [
        {"id": "flash", "context_length": 128000}, {"id": "pro"}, {"id": "future", "context_window": -1},
    ]
    monkeypatch.setattr("assistant.models.infer_model_profile", lambda model: (
        {"context_window": 256000} if model in ("deepseek:flash", "deepseek:pro") else {}
    ))
    with TestClient(create_app()) as client:
        models = client.get(MODELS).json()["models"]
        assert [m["contextWindow"] for m in models] == [128000, 256000, None]


def test_refresh_uses_current_provider_catalogs_and_isolates_failures(tmp_path, monkeypatch, catalogs):
    monkeypatch.setenv("DEEPSEEK_API_KEY", "sk-test")
    (tmp_path / "auth.json").write_text(json.dumps({
        "tokens": dict.fromkeys(["access_token", "refresh_token", "account_id"], "mock"),
    }))
    with TestClient(create_app(), headers=ORIGIN) as client:
        assert [m["id"] for m in client.get(MODELS).json()["models"]] == [FLASH, PRO, CODEX]
        catalogs["api.deepseek.com"] = {"data": [{"id": "future", "name": "Future", "input_modalities": ["image"]}]}
        catalogs["chatgpt.com"] = None
        response = client.get(MODELS, params={"refresh": True})
        assert "private error" not in response.text
        data = response.json()
        assert data["providers"] == {"deepseek": "ready", "openai-codex": "model_unavailable"}
        assert data["models"][0] == {
            "id": "deepseek:future", "name": "Future", "supportsImages": True, "contextWindow": None,
        }
        assert [m["id"] for m in data["models"]] == ["deepseek:future"]
        catalogs["api.deepseek.com"] = None
        catalogs["chatgpt.com"] = {"models": [{"slug": "future", "visibility": "list", "input_modalities": ["text"]}]}
        assert [m["id"] for m in client.get(MODELS).json()["models"]] == ["deepseek:future", "openai-codex:future"]
        catalogs["chatgpt.com"] = None
        assert client.put(DEEPSEEK, json={"apiKey": "sk-other"}).status_code == 400
        data = client.get(MODELS).json()
        assert data["providers"] == {"deepseek": "ready", "openai-codex": "ready"}
        assert [m["id"] for m in data["models"]] == ["deepseek:future", "openai-codex:future"]
        assert not data["models"][1]["supportsImages"]


def chat_response(request, model, text):
    chunk = {
        "id": "reply", "model": model, "object": "chat.completion.chunk", "created": 1,
        "choices": [{"index": 0, "delta": {"role": "assistant", "content": text}, "finish_reason": "stop"}],
    }
    return httpx2.Response(
        200, headers={"Content-Type": "text/event-stream"},
        text="data: " + json.dumps(chunk) + "\n\ndata: [DONE]\n\n", request=request,
    )


def test_overlapping_chats_keep_separate_histories(monkeypatch):
    monkeypatch.setenv("DEEPSEEK_API_KEY", "sk-test")
    started, release = Event(), Event()

    async def send(self, request, **kwargs):
        data = json.loads(request.content)
        question = data["messages"][-1]["content"]
        if question.startswith("A"):
            started.set()
            assert await asyncio.to_thread(release.wait, 5)
        return chat_response(request, data["model"], "答" + question)

    monkeypatch.setattr(httpx2.AsyncClient, "send", send)
    with TestClient(create_app(), headers=ORIGIN) as client, ThreadPoolExecutor(1) as pool:
        def overlap(a, b):
            started.clear()
            release.clear()
            first = pool.submit(client.post, CHAT_URL, json=a)
            try:
                assert started.wait(5)
                second_id = saved_id(client.post(CHAT_URL, json=b))
            finally:
                release.set()
            return saved_id(first.result()), second_id

        def history(conversation_id):
            return client.get(f"{CONVERSATIONS_URL}/{conversation_id}").json()

        a, b = overlap(submit("A1"), submit("B1"))
        assert a != b
        assert overlap(
            {**submit("A2", "2", a), "pydanticAiEntryId": history(a)["headId"]},
            {**submit("B2", "2", b), "pydanticAiEntryId": history(b)["headId"]},
        ) == (a, b)
        assert [m["parts"][0]["text"] for m in history(a)["messages"]] == ["A1", "答A1", "A2", "答A2"]
        assert [m["parts"][0]["text"] for m in history(b)["messages"]] == ["B1", "答B1", "B2", "答B2"]
        assert [item["id"] for item in client.get(CONVERSATIONS_URL).json()] == [b, a]


@pytest.mark.parametrize("load_empty_list", [False, True])
def test_chat_does_not_depend_on_model_list(monkeypatch, load_empty_list):
    monkeypatch.setenv("DEEPSEEK_API_KEY", "sk-test")
    requests = []

    async def send(self, request, **kwargs):
        requests.append(request.url.path)
        if request.url.path == "/models":
            return httpx2.Response(200, json={"data": []}, request=request)
        assert json.loads(request.content)["model"] == "future-chat"
        return chat_response(request, "future-chat", "你好")

    monkeypatch.setattr(httpx2.AsyncClient, "send", send)
    with TestClient(create_app(), headers=ORIGIN) as client:
        if load_empty_list:
            assert client.get(MODELS).json()["models"] == []
            requests.clear()
        response = client.post(CHAT_URL, json={**submit("hi"), "model": "deepseek:future-chat"})
        history = client.get(f"{CONVERSATIONS_URL}/{saved_id(response)}").json()
        assert history["messages"][-1]["metadata"]["model"] == "deepseek:future-chat"
        assert requests == ["/chat/completions"]


@pytest.mark.parametrize(("status", "code"), [
    (401, "model_auth"), (402, "model_quota"), (403, "model_forbidden"), (429, "model_rate_limit"),
    (503, "model_unavailable"), (504, "model_timeout"), (None, "model_timeout"), (400, "model_error"),
    (404, "model_not_found"), (429, "model_quota"),
])
def test_provider_failure_keeps_key_and_reports_safe_error(tmp_path, monkeypatch, status, code):
    env = tmp_path / ".env"
    original = "DEEPSEEK_API_KEY=sk-original\n"
    env.write_text(original)
    requests = []

    async def send(self, request, **kwargs):
        auth = request.headers["authorization"]
        requests.append((request.url.path, auth))
        if len(requests) == 1:
            return httpx2.Response(200, json={"data": [{"id": "deepseek-flash"}]}, request=request)
        if status is None:
            raise httpx2.ReadTimeout(f"private {auth}", request=request)
        detail = {"message": f"private {auth}"}
        if status == 429 and code == "model_quota":
            detail["code"] = "insufficient_quota"
        return httpx2.Response(status, json={"error": detail}, headers={"x-should-retry": "false"}, request=request)

    monkeypatch.setattr(httpx2.AsyncClient, "send", send)
    with TestClient(create_app(), headers=ORIGIN) as client:
        before = client.get(MODELS).json()
        result = client.put(DEEPSEEK, json={"apiKey": "sk-candidate"})
        assert result.status_code == 400
        assert result.json() == {"detail": {"code": "model_error" if status == 404 else code}}
        assert env.read_text() == original
        assert client.get(MODELS).json() == before
        assert requests == [("/models", "Bearer sk-original"), ("/models", "Bearer sk-candidate")]
        response = client.post(CHAT_URL, json=submit("hi"))
        assert requests[-1] == ("/chat/completions", "Bearer sk-original")
        error, = stream_events(response, "error")
        assert error["errorText"] == code
        assert "private" not in response.text and "sk-original" not in response.text
        assert not list(stream_events(response, "data-conversation-saved"))
        assert client.get(CONVERSATIONS_URL).json() == []


@pytest.mark.parametrize(("catalog", "code"), [
    ({"data": []}, "model_catalog_empty"), ({"unexpected": "private"}, "model_error"),
])
def test_unusable_catalog_does_not_create_key(tmp_path, catalogs, catalog, code):
    catalogs["api.deepseek.com"] = catalog
    with TestClient(create_app(), headers=ORIGIN) as client:
        response = client.put(DEEPSEEK, json={"apiKey": "sk-new"})
        assert response.status_code == 400 and response.json() == {"detail": {"code": code}}
        assert not (tmp_path / ".env").exists()
        assert client.get(MODELS).json()["deepSeekKeySource"] is None
