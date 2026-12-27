"""订阅登录、账号绑定和出题工具的命名空间。OAuth 协议和刷新由 Pydantic AI 管理。"""

import asyncio
import json
import secrets
import time
from contextlib import asynccontextmanager
from dataclasses import asdict, dataclass
from uuid import uuid4

import anyio
import httpx2 as httpx
import jwt
from openai import AuthenticationError, OpenAIError
from pydantic_ai.exceptions import UserError
from pydantic_ai.models.openai import OpenAIResponsesModel
from pydantic_ai.providers.openai_chatgpt import (
    CredentialsRefreshError,
    OpenAIChatGPTCredentials,
    OpenAIChatGPTOAuthFlow,
    OpenAIChatGPTProvider,
)

from ..errors import AuthorizationRequired, ModelConnectionError
from ..storage import ModelStorage
from .catalog import catalog_model, validate_catalog

ID = "chatgpt"
NAME = "ChatGPT"
AUTH = "oauth"
USAGE_URL = "https://chatgpt.com/settings/usage"
ISSUER = "https://auth.openai.com"


class SubscriptionTransport(httpx.AsyncHTTPTransport):
    """订阅端要求函数声明、历史调用与指定工具使用同一命名空间。"""

    async def handle_async_request(self, request):
        if request.method == "POST" and request.url.path == "/v1/responses":
            body = json.loads(await request.aread())
            functions = [t for t in body.get("tools", []) if t["type"] == "function"]
            if functions:
                body["tools"] = [t for t in body["tools"] if t["type"] != "function"] + [
                    {
                        "type": "namespace",
                        "name": "rhythm_trainer",
                        "description": "Rhythm exercise tools",
                        "tools": functions,
                    }
                ]
            for item in body.get("input", []):
                if item.get("type") == "function_call":
                    item["namespace"] = "rhythm_trainer"
            choice = body.get("tool_choice")
            if isinstance(choice, dict) and choice.get("type") == "function":
                choice["namespace"] = "rhythm_trainer"
            headers = request.headers.copy()
            headers.pop("content-length", None)
            request = httpx.Request(
                request.method, request.url, headers=headers, json=body, extensions=request.extensions
            )
        return await super().handle_async_request(request)


@dataclass
class CredentialSource:
    storage: ModelStorage
    generation: str | None

    async def load(self) -> OpenAIChatGPTCredentials:
        config = self.storage.read()[ID]
        if (
            not all(config.get(field) for field in ("client_id", "access_token", "refresh_token"))
            or config.get("generation") != self.generation
        ):
            raise ModelConnectionError("ChatGPT 连接已变更，请重新选择模型")
        return OpenAIChatGPTCredentials(
            client_id=config["client_id"],
            access_token=config["access_token"],
            refresh_token=config["refresh_token"],
            id_token=config.get("id_token"),
            scope=config.get("scope", ""),
        )

    async def check_grant(self, response: httpx.Response):
        # SDK 的刷新异常没有结构化错误码。只有明确拒绝刷新凭证才标记失效。
        if response.request.url.host != "auth.openai.com" or response.status_code not in (400, 401):
            return
        await response.aread()
        try:
            rejected = response.json().get("error") == "invalid_grant"
        except (ValueError, AttributeError):
            return
        if rejected:
            self.storage.update(ID, self.generation, needs_authorization=True)

    async def save(self, credentials: OpenAIChatGPTCredentials):
        self.storage.update(
            ID, self.generation, **asdict(credentials), needs_authorization=not credentials.plan_usage_granted
        )


def _identity(credentials: OpenAIChatGPTCredentials, nonce: str, subject: str | None):
    # 在 SDK 的令牌声明检查之外，验证签名和退出后保留的账号绑定。
    try:
        token = credentials.id_token
        key = jwt.PyJWKClient(ISSUER + "/.well-known/jwks.json").get_signing_key_from_jwt(token).key
        claims = jwt.decode(
            token,
            key,
            algorithms=["RS256"],
            audience=credentials.client_id,
            issuer=ISSUER,
            options={"require": ["exp", "sub", "aud", "iss", "nonce"]},
        )
        if claims["nonce"] != nonce or (subject and claims["sub"] != subject):
            raise ValueError("identity mismatch")
        return claims["sub"], claims.get("email", "")
    except (jwt.PyJWTError, ValueError, KeyError, TypeError) as error:
        raise ModelConnectionError("无法确认 ChatGPT 授权身份，请重新授权") from error


@dataclass
class SignIn:
    flow: OpenAIChatGPTOAuthFlow
    origin: str
    expires: float
    consumed: bool = False


class ChatGPTConnection:
    def __init__(self, storage: ModelStorage):
        self.storage = storage
        self.pending: SignIn | None = None
        self._providers: dict[str | None, OpenAIChatGPTProvider] = {}
        self._users: dict[str | None, int] = {}

    def begin(self, origin: str) -> str:
        with self.storage.edit() as state:
            config = state[ID]
            host = state.setdefault("host_id", uuid4().urn)
        try:
            flow = OpenAIChatGPTOAuthFlow(
                app_name="Rhythm Trainer",
                host_id=host,
                client_id=config.get("client_id"),
                id_token_hint=config.get("id_token"),
                redirect_uri=origin.replace("://localhost", "://127.0.0.1") + "/auth/callback",
            )
        except UserError as error:
            raise ModelConnectionError("无法开始授权，请检查本机端口和账号配置") from error
        self.pending = SignIn(flow, origin, time.monotonic() + 600)
        return flow.authorization_url()

    async def finish(self, query: dict):
        pending = self.pending
        if (
            not pending
            or pending.consumed
            or pending.expires < time.monotonic()
            or not secrets.compare_digest(query.get("state", "").encode(), pending.flow.state.encode())
        ):
            raise ModelConnectionError("授权已过期或无效，请返回设置重新授权")
        pending.consumed = True
        if query.get("error"):
            return pending.origin, "cancelled"
        if not query.get("code"):
            raise ModelConnectionError("授权返回信息无效，请重新授权")
        config = self.storage.read()[ID]
        try:
            credentials = await pending.flow.exchange_code(query["code"], client_id=query.get("client_id"))
        except (UserError, CredentialsRefreshError, httpx.HTTPError) as error:
            raise ModelConnectionError("ChatGPT 授权失败，请检查网络或重新授权") from error
        if not credentials.plan_usage_granted:
            raise AuthorizationRequired("请重新授权并允许使用 ChatGPT 订阅额度")
        subject, email = await asyncio.to_thread(_identity, credentials, pending.flow.nonce, config.get("subject"))
        if self.pending is not pending:
            raise ModelConnectionError("授权已被取消或替换，请返回设置重试")
        self.pending = None
        # 授权先落盘，目录请求失败可以手动重试，不复用上一个账号的目录。
        self.storage.update(
            ID,
            config.get("generation"),
            **asdict(credentials),
            generation=str(uuid4()),
            subject=subject,
            email=email,
            needs_authorization=False,
            models=[],
        )
        try:
            await self.refresh_catalog()
        except ModelConnectionError:
            return pending.origin, "catalog-error"
        return pending.origin, "success"

    @asynccontextmanager
    async def _provider(self, config: dict):
        # 同一连接的目录和对话共用 SDK 的刷新锁。最后一个使用者释放外部 HTTP 客户端。
        generation = config.get("generation")
        if generation not in self._providers:
            source = CredentialSource(self.storage, generation)
            self._providers[generation] = OpenAIChatGPTProvider(
                credential_source=source,
                http_client=httpx.AsyncClient(
                    transport=SubscriptionTransport(), event_hooks={"response": [source.check_grant]}
                ),
            )
            self._users[generation] = 0
        self._users[generation] += 1
        try:
            yield self._providers[generation]
        finally:
            self._users[generation] -= 1
            if not self._users[generation]:
                del self._users[generation]
                with anyio.CancelScope(shield=True):
                    await self._providers.pop(generation).client.close()

    @asynccontextmanager
    async def create_model(self, name: str, config: dict):
        async with self._provider(config) as provider:
            yield OpenAIResponsesModel(name, provider=provider)

    async def refresh_catalog(self):
        config = self.storage.read()[ID]
        if not config.get("access_token"):
            raise ModelConnectionError("请先授权 ChatGPT")
        try:
            async with self._provider(config) as provider:
                data = await provider.client.get("/models", cast_to=dict, options={"timeout": 30})
            models = validate_catalog(
                [
                    catalog_model(item["slug"], item["display_name"], item.get("input_modalities"))
                    for item in data["models"]
                    if item.get("visibility") == "list"
                ]
            )
        except AuthenticationError as error:
            self.storage.update(ID, config.get("generation"), needs_authorization=True)
            raise AuthorizationRequired("ChatGPT 授权已失效，请重新授权") from error
        except (
            OpenAIError,
            CredentialsRefreshError,
            httpx.HTTPError,
            ValueError,
            KeyError,
            TypeError,
            AttributeError,
        ) as error:
            raise ModelConnectionError("无法获取 ChatGPT 模型列表，请检查网络或重新授权") from error
        self.storage.update(ID, config.get("generation"), models=models, needs_authorization=False)

    async def disconnect(self):
        self.pending = None
        with self.storage.edit() as state:
            config = state[ID]
            state[ID] = {k: config[k] for k in ("client_id", "subject", "email") if k in config}
            state[ID].update(models=[], generation=str(uuid4()))
        if config.get("refresh_token"):
            try:
                async with httpx.AsyncClient(timeout=15) as client:
                    discovery = await client.get(ISSUER + "/.well-known/openid-configuration")
                    endpoint = discovery.raise_for_status().json()["revocation_endpoint"]
                    if not endpoint.startswith(ISSUER + "/"):
                        return False
                    response = await client.post(
                        endpoint,
                        data={
                            "token": config["refresh_token"],
                            "token_type_hint": "refresh_token",
                            "client_id": config["client_id"],
                        },
                    )
                    response.raise_for_status()
            except (httpx.HTTPError, ValueError, KeyError, AttributeError, TypeError):
                return False
        return True
