import os

from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic_ai import Agent
from pydantic_ai.settings import ModelSettings
from pydantic_ai.ui.vercel_ai import VercelAIAdapter

from api.http_policy import OriginCheckedRoute

router = APIRouter(route_class=OriginCheckedRoute)
agent = Agent(
    "deepseek:deepseek-flash",
    defer_model_check=True,
    # DeepSeek 的 Chat Completions 用 thinking.type 关闭思考，避免产生非文本历史。
    model_settings=ModelSettings(extra_body={"thinking": {"type": "disabled"}}),
    instructions="你是节奏训练助手。用简明的纯文本解释节奏，给出可以跟着数拍或拍手的具体例子。",
)


def get_agent() -> Agent:
    if not os.getenv("DEEPSEEK_API_KEY", "").strip():
        raise HTTPException(503, "请在后端配置 DEEPSEEK_API_KEY 后重启服务。")
    return agent


@router.post("/api/chat")
async def chat(request: Request, model_agent: Agent = Depends(get_agent)):
    return await VercelAIAdapter.dispatch_request(request, agent=model_agent, sdk_version=7)
