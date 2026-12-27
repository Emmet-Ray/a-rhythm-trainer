"""可向用户展示的连接异常和模型调用错误。"""

from openai import OpenAIError
from pydantic_ai.exceptions import (
    ModelHTTPError,
    UnexpectedModelBehavior,
    UsageLimitExceeded,
)
from pydantic_ai.providers.openai_chatgpt import (
    CredentialsPersistenceError,
    CredentialsRefreshError,
)


class ModelConnectionError(ValueError):
    """可直接呈现给用户的错误，不包含供应商响应。"""


class AuthorizationRequired(ModelConnectionError):
    """供应商明确拒绝凭证；网络故障不属于授权失效。"""


class ModelOutputLimitReached(UnexpectedModelBehavior):
    """供应商因输出预算耗尽而结束，不能执行本次未完成的工具调用。"""


def public_model_error(error: Exception) -> str:
    """只展示固定说明，不把供应商响应、请求体和认证信息发送给浏览器。"""
    if isinstance(error, ModelConnectionError):
        return str(error)
    if isinstance(error, CredentialsRefreshError):
        return "ChatGPT 凭证刷新失败，请检查网络或重新授权"
    if isinstance(error, CredentialsPersistenceError):
        return "ChatGPT 新凭证保存失败，请检查连接配置后重新授权"
    if isinstance(error, ModelOutputLimitReached):
        return "本次输出达到模型上限，未能完成。可以缩小谱面范围后重试"
    status = getattr(error, "status_code", 0)
    if isinstance(error, (ModelHTTPError, OpenAIError)):
        return {
            401: "模型凭证无效，请在设置 → 模型服务中更新 API Key 或重新授权",
            402: "模型额度不足，请检查当前服务的额度",
            429: "模型请求受限，请稍后重试或检查当前服务的额度",
        }.get(status, "模型服务请求失败，请稍后重试。")
    if isinstance(error, TimeoutError):
        return "助手运行超时，请稍后继续。"
    if isinstance(error, UsageLimitExceeded):
        return "本次工具调用或模型请求次数已达上限，请调整要求后继续。"
    return "助手运行失败，请重试。"
