"""单文件模型配置。读者看到完整快照，写者在进程间互斥。"""

import fcntl
import json
import os
import tempfile
from collections.abc import Collection, Generator
from contextlib import contextmanager
from pathlib import Path

from .errors import ModelConnectionError


class ModelStorage:
    def __init__(self, path: Path, providers: Collection[str]):
        self.path = path
        self.providers = providers

    def read(self) -> dict:
        """只读快照不触发写入。旧配置缺少新服务时，仅在内存补上默认值。"""
        try:
            state: dict = json.loads(self.path.read_text()) if self.path.exists() else {}
            if not isinstance(state, dict):
                raise ValueError("invalid configuration")
            for name in self.providers:
                config = state.setdefault(name, {"models": []})
                if not isinstance(config, dict) or not isinstance(config.get("models", []), list):
                    raise ValueError("invalid connection")
                if not all(
                    isinstance(item, dict) and isinstance(item.get("id"), str) for item in config.get("models", [])
                ):
                    raise ValueError("invalid model catalog")
            return state
        except (OSError, ValueError) as error:
            raise ModelConnectionError("模型配置无法读取，请检查数据目录") from error

    @contextmanager
    def edit(self) -> Generator[dict, None, None]:
        try:
            self.path.parent.mkdir(parents=True, exist_ok=True)
            fd = os.open(self.path.with_suffix(".lock"), os.O_CREAT | os.O_RDWR, 0o600)
            lock = os.fdopen(fd, "a")
        except OSError as error:
            raise ModelConnectionError("无法锁定模型连接，请检查数据目录") from error
        with lock:
            try:
                fcntl.flock(lock, fcntl.LOCK_EX)
            except OSError as error:
                raise ModelConnectionError("无法锁定模型连接，请检查数据目录") from error
            state = self.read()
            yield state
            self._save(state)

    def update(self, name: str, expected_generation: str | None, **changes):
        """网络请求期间允许断开或更换连接，迟到的结果不能覆盖新连接。"""
        with self.edit() as state:
            current = state[name]
            if current.get("generation") != expected_generation:
                raise ModelConnectionError("模型连接已变更，请重试")
            current.update(changes)

    def _save(self, state: dict) -> None:
        try:
            fd, name = tempfile.mkstemp(dir=self.path.parent)
            try:
                with os.fdopen(fd, "w") as out:
                    json.dump(state, out)
                    out.flush()
                    os.fsync(out.fileno())
                os.replace(name, self.path)
            finally:
                Path(name).unlink(missing_ok=True)
        except OSError as error:
            raise ModelConnectionError("模型配置无法保存，请检查数据目录") from error
