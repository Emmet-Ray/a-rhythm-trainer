"""本地 API 的来源检查与缓存策略。"""

from urllib.parse import urlsplit

from fastapi import HTTPException, Request
from fastapi.routing import APIRoute
from starlette.datastructures import MutableHeaders
from starlette.types import ASGIApp, Message, Receive, Scope, Send

from api.dependencies import get_http_settings


class ApiCacheControlMiddleware:
    """只在发送响应头时设置默认策略，直接转发 SSE 数据和断开通知。"""

    def __init__(self, app: ASGIApp):
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http" or not scope["path"].startswith("/api/"):
            await self.app(scope, receive, send)
            return

        async def send_with_cache_control(message: Message) -> None:
            if message["type"] == "http.response.start":
                MutableHeaders(scope=message).setdefault("Cache-Control", "no-store")
            await send(message)

        await self.app(scope, receive, send_with_cache_control)


def _origin_allowed(request: Request) -> bool:
    origins = request.headers.getlist("origin")
    if not origins:
        # 同源读取可能不带 Origin，明确标记为跨站的请求仍拒绝。
        return (
            request.method in ("GET", "HEAD", "OPTIONS")
            and "cross-site" not in request.headers.getlist("sec-fetch-site")
        )
    if len(origins) != 1:
        return False
    value = origins[0]
    if value not in get_http_settings(request).allowed_origins:
        return False

    # 即使白名单配置有误，也拒绝 null、通配符和格式不合法的来源。
    try:
        origin = urlsplit(value)
        origin.port  # 检查端口格式。
        return (
            origin.scheme in ("http", "https")
            and bool(origin.hostname)
            and origin.username is None
            and origin.password is None
            and not origin.path
            and not origin.query
            and not origin.fragment
            and value == f"{origin.scheme}://{origin.netloc}"
            and "*" not in value
        )
    except ValueError:
        return False


class OriginCheckedRoute(APIRoute):
    """在读取请求体和解析依赖之前校验业务接口的来源。"""

    def get_route_handler(self):
        handler = super().get_route_handler()

        async def handle(request: Request):
            if not _origin_allowed(request):
                raise HTTPException(403, "请求来源不受允许，请检查 Origin 和 ALLOWED_ORIGINS。")
            return await handler(request)

        return handle
