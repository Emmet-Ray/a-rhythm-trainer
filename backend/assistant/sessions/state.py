"""会话展示信息。"""

from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field
from pydantic_ai.conversation_store import ConversationRecord

from assistant.models import ModelSelection


class CardState(BaseModel):
    model_config = ConfigDict(strict=True)
    answer_viewed: bool = False


class SessionTitle(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    title: str = Field(min_length=1, max_length=60, pattern=r"^[^\r\n]+$")


class SessionMetadata(BaseModel):
    updated_at: datetime | None = None
    model_selection: ModelSelection | None = None
    card_states: dict[str, CardState] = Field(default_factory=dict)

    @classmethod
    def read(cls, record: ConversationRecord):
        return cls.model_validate(record.metadata or {})


def summary(record: ConversationRecord) -> dict:
    # SDK 更新时间只反映消息保存，标题和卡片等单独更新。
    details = SessionMetadata.read(record)
    return {
        "id": record.conversation_id,
        "title": record.title or "新对话",
        "updated_at": max(
            record.updated_at, details.updated_at or record.updated_at
        ).isoformat(),
    }
