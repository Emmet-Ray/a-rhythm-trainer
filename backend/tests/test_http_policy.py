import pytest
from fastapi import Response
from fastapi.testclient import TestClient

from main import create_app


@pytest.mark.parametrize("path", [
    "/api/assistant/sessions",
    "/api/model-connections",
    "/api/custom-exercises?mode=tapping",
    "/api/local-data/records",
])
def test_read_origin_policy(path):
    origin = "http://localhost:5173"
    with TestClient(create_app()) as client:
        assert client.get(path).status_code == 200
        assert client.get(path, headers={"Origin": origin}).status_code == 200
        for headers in [
            {"Origin": "https://example.invalid"},
            {"Origin": "null"},
            [("Origin", origin), ("Origin", origin)],
            {"Sec-Fetch-Site": "cross-site"},
        ]:
            assert client.get(path, headers=headers).status_code == 403


def test_proxy_origin_allowlist_rejects_malformed_and_forwarded_origins(monkeypatch):
    monkeypatch.delenv("ALLOWED_ORIGINS", raising=False)
    origin = "https://rhythm.example"
    monkeypatch.setenv("AI_ALLOWED_ORIGINS", f"http://localhost:8080,{origin}")
    path = "/api/assistant/sessions/p/messages"
    with TestClient(create_app(), client=("172.18.0.2", 1234)) as client:
        for allowed in ("http://localhost:8080", origin):
            assert client.post(path, headers={"Origin": allowed}).status_code == 422
        for headers in [
            {"Origin": "null"},
            {"Origin": origin + "/"},
            {"Origin": origin + ":bad"},
            {"Origin": "https://evil.example", "X-Forwarded-Host": "rhythm.example",
             "X-Forwarded-For": "127.0.0.1", "X-Forwarded-Proto": "https"},
            {"Sec-Fetch-Site": "cross-site"},
            [("Origin", origin), ("Origin", origin)],
        ]:
            assert client.post(path, headers=headers).status_code == 403, headers


@pytest.mark.parametrize("method,path", [
    ("POST", "/api/assistant/sessions/p/messages"),
    ("PUT", "/api/model-connections/deepseek/key"),
    ("POST", "/api/custom-exercises"),
    ("POST", "/api/local-data/records"),
])
def test_origin_rejected_before_body_parsing(method, path):
    with TestClient(create_app()) as client:
        for origin, status in [(None, 403), ("https://example.invalid", 403), ("http://localhost:5173", 422)]:
            headers = {"Content-Type": "application/json"}
            if origin is not None:
                headers["Origin"] = origin
            response = client.request(method, path, headers=headers, content="{")
            assert response.status_code == status


@pytest.mark.parametrize("method,path,body", [
    ("POST", "/api/assistant/sessions/p/messages", {"provider": "private-input", "model": "test"}),
    ("PUT", "/api/model-connections/deepseek/key", {"key": {"value": "private-input"}}),
    ("POST", "/api/custom-exercises", {"name": "private-input"}),
    ("POST", "/api/local-data/records/lookup", {"exerciseId": "private-input"}),
])
def test_request_validation_does_not_echo_input(method, path, body):
    with TestClient(create_app(), headers={"Origin": "http://localhost:5173"}) as client:
        response = client.request(method, path, json=body)
        assert response.status_code == 422
        assert response.json() == {"detail": "请求参数格式错误。"}


def test_delete_requires_origin_but_authorization_callback_allows_cross_site(configured_assistant):
    from assistant_fakes import submit
    with TestClient(create_app()) as client:
        path = "/api/assistant/sessions"
        sid = "demo"
        assert client.post(path+"/demo/messages",json=submit(sid),headers={"Origin":"http://localhost:5173"}).status_code==200
        assert client.delete(f"{path}/{sid}").status_code == 403
        assert client.get(f"{path}/{sid}").status_code == 200
        cross_site = {"Sec-Fetch-Site": "cross-site"}
        assert client.get("/auth/callback?state=invalid", headers=cross_site).status_code == 400


def test_api_cache_policy_applies_to_success_and_errors(configured_assistant):
    from assistant_fakes import submit
    with TestClient(create_app(), headers={"Origin": "http://localhost:5173"}) as client:
        sessions = "/api/assistant/sessions"
        path=sessions+"/demo"
        for response, status in [
            (client.post(path+"/messages",json=submit("demo")),200),
            (client.get("/api/custom-exercises?mode=tapping"), 200),
            (client.put("/api/model-connections/deepseek/key", json={"key": ""}), 400),
            (client.get(sessions, headers={"Origin": "https://example.invalid"}), 403),
            (client.get("/api/missing"), 404),
            (client.get(sessions + "?limit=0"), 422),
            (client.post(path + "/messages", json=submit("demo")), 409),
            (client.delete(path), 204),
        ]:
            assert response.status_code == status
            assert response.headers.get_list("cache-control") == ["no-store"], response.request.url


def test_cache_policy_preserves_explicit_headers_and_skips_non_api_paths():
    app = create_app()

    @app.get("/api/cacheable")
    def cacheable():
        return Response(headers={"Cache-Control": "private, max-age=60"})

    with TestClient(app) as client:
        response = client.get("/api/cacheable")
        assert response.headers.get_list("cache-control") == ["private, max-age=60"]
        assert "cache-control" not in client.get("/api-other").headers
