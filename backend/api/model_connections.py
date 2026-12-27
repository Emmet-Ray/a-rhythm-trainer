"""模型设置接口；浏览器只拿到状态和目录，凭证不回传。"""

from urllib.parse import urlsplit

from assistant.models import ModelConnectionError, ProviderName
from fastapi import APIRouter, Request
from fastapi.responses import HTMLResponse, RedirectResponse
from pydantic import BaseModel, SecretStr

from api.dependencies import ModelServiceDep
from api.http_policy import OriginCheckedRoute

router = APIRouter(prefix="/api/model-connections", route_class=OriginCheckedRoute)
callback_router = APIRouter()


class ApiKey(BaseModel):
    key: SecretStr


@router.get("")
def read_connections(models: ModelServiceDep):
    return models.get_connections()


@router.put("/{provider}/key")
def configure_key(provider: ProviderName, body: ApiKey, models: ModelServiceDep):
    return models.configure_api_key(provider, body.key.get_secret_value())


@router.delete("/{provider}/key")
def remove_key(provider: ProviderName, models: ModelServiceDep):
    return models.remove_api_key(provider)


@router.post("/{provider}/models")
async def refresh_models(provider: ProviderName, models: ModelServiceDep):
    return await models.refresh_catalog(provider)


@router.post("/chatgpt/authorize")
async def authorize(request: Request, models: ModelServiceDep):
    origin = request.headers["origin"]
    parsed = urlsplit(origin)
    if parsed.scheme != "http" or parsed.hostname not in ("localhost", "127.0.0.1"):
        raise ModelConnectionError("请在本机通过 http://127.0.0.1 或 http://localhost 打开网站后授权")
    return {"url": models.chatgpt.begin(origin)}


@router.delete("/chatgpt/authorization")
async def sign_out(models: ModelServiceDep):
    confirmed = await models.chatgpt.disconnect()
    return {
        "connections": models.get_connections(),
        "message": "已移除 ChatGPT 授权"
        if confirmed
        else "已清除本地凭证，未能确认远端撤销，可在 ChatGPT 设置中断开应用",
    }


@callback_router.get("/auth/callback")
async def callback(request: Request, models: ModelServiceDep):
    query = dict(request.query_params)
    # Uvicorn logs the scope at response time. Never log the authorization code.
    request.scope["query_string"] = b""
    try:
        origin, result = await models.chatgpt.finish(query)
    except ModelConnectionError as error:
        return HTMLResponse(
            '<!doctype html><meta charset="utf-8"><title>授权未完成</title><h1>授权未完成</h1><p>'
            + str(error)
            + '</p><a href="/settings?category=models">返回模型服务设置</a>',
            status_code=400,
            headers={"Cache-Control": "no-store", "Referrer-Policy": "no-referrer"},
        )
    return RedirectResponse(
        origin
        + "/settings?category=models&provider=chatgpt&authorization="
        + result,
        status_code=303,
        headers={"Cache-Control": "no-store", "Referrer-Policy": "no-referrer"},
    )
