"""已接入的模型服务。只有 ChatGPT 使用订阅授权。"""
from . import chatgpt, deepseek, zhipu

API_KEY_PROVIDERS = {p.ID: p for p in (deepseek, zhipu)}
PROVIDERS = {**API_KEY_PROVIDERS, chatgpt.ID: chatgpt}
