"""SDK 持有历史及版本。应用只协调会话详情修改和删除。"""

import asyncio
import fcntl
import logging
import sqlite3
from contextlib import asynccontextmanager
from datetime import UTC, datetime
from pathlib import Path

from pydantic_ai.conversation_store import ConversationRecord
from pydantic_ai.exceptions import UserError
from pydantic_ai_harness.conversation_store import SqliteConversationStore

from assistant.models import ModelConnectionError, ModelSelection

from assistant.models.requests import has_images
from .messages import has_exercise
from .state import CardState, SessionMetadata, summary


class SessionBusy(Exception):
    pass


class SessionStorageError(Exception):
    pass


class SessionStore:
    def __init__(self, directory: Path):
        directory.mkdir(parents=True, exist_ok=True, mode=0o700)
        self._writer = (directory / ".writer.lock").open("a")
        try:
            fcntl.flock(self._writer, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except OSError as error:
            self.close()
            raise SessionStorageError(
                "会话目录已被另一个后端使用，请使用单 worker。"
            ) from error
        self.sdk = SqliteConversationStore(
            database=directory / "conversations.sqlite3", media_store=None
        )
        # SDK 的 update 替换整份 metadata，串行化应用的读改写，避免卡片与选模互相覆盖。
        self._details = asyncio.Lock()
        self._active: set[str] = set()

    def close(self):
        self._writer.close()

    async def get(self, sid: str) -> ConversationRecord:
        record = await self.sdk.read_record(sid)
        if record is None or record.head_id is None:
            raise KeyError(sid)
        return record

    async def history(self, record: ConversationRecord):
        # 同一记录的 head_id 和展示消息必须对应同一版本。
        return [entry.message for entry in await self.sdk.read_history(record.head_id)]

    async def list(self, *, offset: int = 0, limit: int = 30) -> dict:
        items = []
        for record in await self.sdk.list_conversations():
            if record.head_id is None:
                continue
            try:
                items.append({**summary(record), "unreadable": False})
            except (ValueError, TypeError):
                items.append(
                    {
                        "id": record.conversation_id,
                        "title": "无法读取的对话",
                        "updated_at": record.updated_at.isoformat(),
                        "unreadable": True,
                    }
                )
        items.sort(key=lambda item: item["updated_at"], reverse=True)
        return {"sessions": items[offset : offset + limit], "total": len(items)}

    def _require_idle(self, sid: str):
        if sid in self._active:
            raise SessionBusy("请等待本轮结束后再操作。")

    @asynccontextmanager
    async def sending(self, sid: str):
        async with self._details:
            self._require_idle(sid)
            self._active.add(sid)
        try:
            yield await self.sdk.read_record(sid)
        finally:
            self._active.remove(sid)

    async def delete(self, sid: str):
        async with self._details:
            self._require_idle(sid)
            await self.get(sid)
            await self.sdk.delete(sid)

    async def _update(self, sid: str, details: SessionMetadata, **changes):
        details.updated_at = datetime.now(UTC)
        return await self.sdk.update(
            sid, metadata=details.model_dump(mode="json"), **changes
        )

    async def initialize(self, sid: str, title: str, selection: ModelSelection):
        # SDK 已保存首轮。仅补充详情，失败时允许重新选择模型。
        try:
            async with self._details:
                details = SessionMetadata.read(await self.get(sid))
                details.model_selection = selection
                await self.sdk.update(
                    sid, title=title, metadata=details.model_dump(mode="json")
                )
        except (sqlite3.Error, OSError, UserError):
            logging.getLogger(__name__).warning("会话详情未保存")

    async def rename(self, sid: str, title: str):
        async with self._details:
            self._require_idle(sid)
            details = SessionMetadata.read(await self.get(sid))
            return summary(await self._update(sid, details, title=title))

    async def select_model(
        self, sid: str, selection: ModelSelection, *, supports_images: bool | None
    ):
        async with self._details:
            self._require_idle(sid)
            record = await self.get(sid)
            if supports_images is False and any(
                map(has_images, await self.history(record))
            ):
                raise ModelConnectionError("此对话包含图片，请选择支持图片的模型")
            details = SessionMetadata.read(record)
            if details.model_selection != selection:
                details.model_selection = selection
                await self._update(sid, details)

    async def update_card(self, sid: str, exercise_id: str, state: CardState):
        async with self._details:
            record = await self.get(sid)
            if not has_exercise(await self.history(record), exercise_id):
                raise KeyError(exercise_id)
            details = SessionMetadata.read(record)
            previous = details.card_states.get(exercise_id)
            if previous and previous.answer_viewed:
                state = state.model_copy(update={"answer_viewed": True})
            if previous != state:
                details.card_states[exercise_id] = state
                await self._update(sid, details)
            return state
