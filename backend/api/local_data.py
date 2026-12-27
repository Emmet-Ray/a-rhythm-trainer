"""题库管理与按档案、尝试查询和保存练习历史。"""

from contextlib import contextmanager
from datetime import datetime, timezone
from typing import Literal
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError
from fastapi import APIRouter, HTTPException, Query
from pydantic import Field, ValidationError
from sqlalchemy import Engine
from sqlalchemy.orm import Session
from api.dependencies import DatabaseEngine
from api.http_policy import OriginCheckedRoute
from db.practice_records import create_record, write_record_attempt, delete_record_archive, clear_record_archives
from db.practice_record_queries import (record_totals, list_record_archives, lookup_record_history,
                                       query_record_progress, read_record_archive)
from db.custom_exercises import custom_exercise_totals, clear_custom_exercises
from domain.practice_records import (
    NonBlank, PracticeAttempt, PracticeHistoryPage, PracticeModel, PracticeRecord,
    PracticeTarget, RecordListPage, RecordSummary, RecordTotals, Timestamp,
)


router = APIRouter(prefix="/api/local-data", route_class=OriginCheckedRoute)


class AttemptBody(PracticeModel):
    attempt: PracticeAttempt
    updatedAt: Timestamp
    title: NonBlank


class ProgressQuery(PracticeModel):
    targets: list[PracticeTarget] = Field(max_length=50)


@contextmanager
def record_session(engine: Engine):
    try:
        with Session(engine) as session:
            yield session
    except ValidationError:
        # 请求已由 FastAPI 校验。此处的校验错误可能包含库中的原始练习数据。
        raise HTTPException(500, "已保存的练习记录格式无效。") from None
    except LookupError as error:
        raise HTTPException(404, str(error)) from None
    except ValueError as error:
        raise HTTPException(422, str(error)) from None


@router.get("/records/summary")
def records_summary(engine: DatabaseEngine) -> RecordTotals:
    with record_session(engine) as session:
        return record_totals(session)


@router.get("/records", response_model_exclude_unset=True)
def list_records(engine: DatabaseEngine, mode: Literal["all", "tapping", "dictation"] = "all",
                 page: int = Query(1, ge=1), page_size: int = Query(10, ge=1, le=100),
                 after: datetime | None = None, before: datetime | None = None, zone: str = "UTC") -> RecordListPage:
    try:
        tz = ZoneInfo(zone)
    except (ZoneInfoNotFoundError, ValueError):
        raise HTTPException(422, "时区无效") from None
    before = before or datetime.now(timezone.utc)
    if before.tzinfo is None or (after is not None and after.tzinfo is None):
        raise HTTPException(422, "时间须包含时区")
    with record_session(engine) as session:
        return list_record_archives(session, mode=mode, page=page, page_size=page_size,
                                    after=after, before=before, tz=tz)


@router.post("/records/lookup", response_model_exclude_unset=True)
def lookup_record(body: PracticeTarget, engine: DatabaseEngine) -> PracticeHistoryPage | None:
    with record_session(engine) as session:
        return lookup_record_history(session, body)


@router.post("/records/progress", response_model_exclude_unset=True)
def record_progress(body: ProgressQuery, engine: DatabaseEngine) -> list[RecordSummary | None]:
    with record_session(engine) as session:
        return query_record_progress(session, body.targets)


@router.post("/records")
def start_record(body: PracticeRecord, engine: DatabaseEngine):
    with record_session(engine) as session, session.begin():
        row = create_record(session, body)
        return {"id": row.id}


@router.get("/records/{record_id}", response_model_exclude_unset=True)
def read_record(record_id: str, engine: DatabaseEngine, page: int = Query(1, ge=1),
                page_size: int = Query(10, ge=1, le=100)) -> PracticeHistoryPage:
    with record_session(engine) as session:
        return read_record_archive(session, record_id, page=page, page_size=page_size)


def write_attempt(record_id, body, engine, *, create):
    with record_session(engine) as session, session.begin():
        write_record_attempt(session, record_id, body.attempt, body.updatedAt, body.title, create=create)
    return {"ok": True}


@router.post("/records/{record_id}/attempts")
def start_attempt(record_id: str, body: AttemptBody, engine: DatabaseEngine):
    return write_attempt(record_id, body, engine, create=True)


@router.put("/records/{record_id}/attempts/{attempt_id}")
def update_attempt(record_id: str, attempt_id: str, body: AttemptBody, engine: DatabaseEngine):
    if body.attempt.id != attempt_id:
        raise HTTPException(422, "尝试 ID 不匹配")
    return write_attempt(record_id, body, engine, create=False)


@router.delete("/records/{record_id}")
def delete_record(record_id: str, engine: DatabaseEngine):
    with record_session(engine) as session, session.begin():
        delete_record_archive(session, record_id)
    return {"ok": True}


@router.delete("/records")
def clear_records(engine: DatabaseEngine):
    with record_session(engine) as session, session.begin():
        clear_record_archives(session)
    return {"ok": True}


@router.get("/exercises")
def exercise_summary(engine: DatabaseEngine):
    with Session(engine) as session:
        return custom_exercise_totals(session)


@router.delete("/exercises")
def clear_exercises(engine: DatabaseEngine):
    with Session(engine) as session, session.begin():
        clear_custom_exercises(session)
    return {"ok": True}
