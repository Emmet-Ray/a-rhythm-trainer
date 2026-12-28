"""本地实例的环境配置。"""

import logging
import os
from dataclasses import dataclass
from pathlib import Path
from tempfile import TemporaryDirectory
from typing import Annotated

from dotenv import dotenv_values, set_key
from pydantic import BaseModel, ConfigDict, Field, Secret, StringConstraints

DEEPSEEK_KEY = "DEEPSEEK_API_KEY"


@dataclass(frozen=True)
class HttpSettings:
    allowed_origins: tuple[str, ...]

    @classmethod
    def from_env(cls):
        values = (
            os.getenv("ALLOWED_ORIGINS")
            or os.getenv("AI_ALLOWED_ORIGINS")
            or "http://localhost:5173,http://127.0.0.1:5173,http://localhost:8000,http://127.0.0.1:8000,http://localhost:8080,http://127.0.0.1:8080"
        )
        return cls(tuple(value.strip() for value in values.split(",") if value.strip()))


# 写入 .env 的密钥只接受单行可见 ASCII，不允许内部空格。
DeepSeekKey = Secret[Annotated[str, StringConstraints(strip_whitespace=True, pattern=r"^[!-~]{1,512}$")]]


class DeepSeekSettings(BaseModel):
    model_config = ConfigDict(extra="forbid")
    api_key: DeepSeekKey | None = Field(alias="apiKey")


def _env_file() -> Path:
    return Path(os.getenv("RHYTHM_ENV_FILE") or Path(__file__).resolve().parents[1] / ".env")


def read_deepseek_key() -> tuple[str | None, str | None]:
    try:
        if key := dotenv_values(_env_file(), interpolate=False).get(DEEPSEEK_KEY):
            return key, "file"
    except (OSError, UnicodeError):
        logging.warning("无法读取 .env，请检查文件编码和权限。")
    if key := os.getenv(DEEPSEEK_KEY):
        return key, "environment"
    return None, None


def write_deepseek_key(key: DeepSeekKey | None):
    env_file = _env_file()
    value = key.get_secret_value() if key is not None else ""
    if not env_file.is_mount():
        set_key(env_file, DEEPSEEK_KEY, value)
        return

    # Docker 单文件挂载不能被 set_key 的原子重命名替换。先在私有目录完成编辑，再原地写回。
    with TemporaryDirectory() as directory, env_file.open("r+b") as target:
        draft = Path(directory) / ".env"
        draft.write_bytes(target.read())
        set_key(draft, DEEPSEEK_KEY, value)
        target.seek(0)
        target.write(draft.read_bytes())
        target.truncate()
