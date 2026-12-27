"""按题目档案与尝试保存历史；谱面归并和事务由本模块负责。"""

from datetime import datetime
from copy import deepcopy
from sqlalchemy import JSON, String, Boolean, ForeignKey, Index, CheckConstraint, select, update, delete
from sqlalchemy.orm import Mapped, mapped_column
from .database import Base
from domain import practice_records as records
from domain.rhythm import RhythmExercise, score_identity


class PracticeRecord(Base):
    __tablename__ = "practice_records"
    __table_args__ = (
        CheckConstraint("mode IN ('tapping', 'dictation')"),
        CheckConstraint("source IN ('preset', 'random', 'custom', 'ai')"),
        Index("ix_practice_records_identity", "source", "exercise_id", "mode"),
        Index("ix_practice_records_updated", "updated_at", "id"),
    )
    id: Mapped[str] = mapped_column(String, primary_key=True)
    source: Mapped[str] = mapped_column(String, nullable=False)
    exercise_id: Mapped[str] = mapped_column(String, nullable=False)
    mode: Mapped[str] = mapped_column(String, nullable=False)
    title: Mapped[str] = mapped_column(String, nullable=False)
    exercise: Mapped[dict] = mapped_column(JSON, nullable=False)
    started_at: Mapped[str] = mapped_column(String, nullable=False)
    updated_at: Mapped[str] = mapped_column(String, nullable=False)


class PracticeAttempt(Base):
    __tablename__ = "practice_attempts"
    __table_args__ = (
        Index("ix_practice_attempts_record_time", "record_id", "started_at", "completed_at", "id"),
        Index("ix_practice_attempts_completed", "completed_at"),
    )
    id: Mapped[str] = mapped_column(String, primary_key=True)
    record_id: Mapped[str] = mapped_column(ForeignKey("practice_records.id", ondelete="CASCADE"), nullable=False)
    started_at: Mapped[str | None] = mapped_column(String)
    completed_at: Mapped[str | None] = mapped_column(String)
    passed: Mapped[bool | None] = mapped_column(Boolean)
    viewed_answer: Mapped[bool | None] = mapped_column(Boolean)
    details: Mapped[dict] = mapped_column(JSON, nullable=False)


def find_record(session, source, exercise_id, mode, exercise):
    score = score_identity(exercise)
    candidates = session.scalars(select(PracticeRecord).where(
        PracticeRecord.source == source, PracticeRecord.exercise_id == exercise_id,
        PracticeRecord.mode == mode))
    return next((row for row in candidates if score_identity(row.exercise) == score), None)


def record_fields(row):
    return {"id": row.id, "source": row.source, "exerciseId": row.exercise_id,
            "mode": row.mode, "title": row.title, "exercise": row.exercise,
            "startedAt": row.started_at, "updatedAt": row.updated_at}


def attempt_fields(row, mode):
    fields = {**deepcopy(row.details), "id": row.id, "completedAt": row.completed_at}
    if mode == "tapping":
        fields["passed"] = row.passed
        if row.started_at is not None:
            fields["startedAt"] = row.started_at
    else:
        fields.update(startedAt=row.started_at, viewedAnswer=row.viewed_answer)
    return fields


def attempt_values(attempt: records.PracticeAttempt):
    tapping = isinstance(attempt, records.TappingAttempt)
    return {
        "started_at": None if tapping else attempt.startedAt,
        "completed_at": attempt.completedAt,
        "passed": attempt.passed if tapping else None,
        "viewed_answer": None if tapping else attempt.viewedAnswer,
        "details": attempt.model_dump(exclude_unset=True, exclude={"id", "startedAt", "completedAt", "passed", "viewedAnswer"}),
    }


def lock_records(session):
    # SQLite 在读后升级写事务可能冲突；先取得写锁，保证谱面比较与创建原子执行
    session.execute(update(PracticeRecord).where(PracticeRecord.id == "").values(title=PracticeRecord.title))


def create_record(session, value: records.PracticeRecord):
    """首次保存原子创建/复用档案并插入尝试；重试已有尝试不覆盖后来更新。"""
    lock_records(session)
    row = find_record(session, value.source, value.exerciseId, value.mode, value.exercise)
    by_id = session.get(PracticeRecord, value.id)
    if by_id is not None and by_id is not row:
        raise ValueError("档案 ID 已用于其他题目")
    if row is None:
        row = PracticeRecord(id=value.id, source=value.source, exercise_id=value.exerciseId,
                             mode=value.mode, title=value.title, exercise=value.exercise.model_dump(exclude_unset=True),
                             started_at=value.startedAt, updated_at=value.updatedAt)
        session.add(row)
        session.flush()
    for attempt in value.attempts:
        _save_attempt(session, row, attempt, value.updatedAt, value.title, create=True)
    return row


def _save_attempt(session, row, attempt: records.PracticeAttempt, updated_at, title, *, create):
    """创建和更新分离；更新不存在的尝试拒绝写入，固定 ID 的创建重试无副作用。"""
    existing = session.get(PracticeAttempt, attempt.id)
    if existing is not None and existing.record_id != row.id:
        raise ValueError("尝试 ID 已用于其他档案")
    if create and existing is not None:
        return existing
    if not create and existing is None:
        raise LookupError("这次练习记录已被删除，请重新进入练习")
    if existing is not None and isinstance(attempt, records.DictationAttempt):
        if existing.completed_at is not None:
            if attempt.model_dump(exclude_unset=True) == attempt_fields(existing, row.mode):
                return existing
            raise ValueError("已完成的听写不能修改")
        if existing.started_at != attempt.startedAt:
            raise ValueError("听写开始时间不能修改")
        if existing.viewed_answer and not attempt.viewedAnswer:
            raise ValueError("不能撤销已查看答案的记录")
    elif existing is not None and existing.completed_at != attempt.completedAt:
        raise ValueError("击拍完成时间不能修改")

    if existing is None:
        existing = PracticeAttempt(id=attempt.id, record_id=row.id, **attempt_values(attempt))
        session.add(existing)
    else:
        for key, value in attempt_values(attempt).items():
            setattr(existing, key, value)
    row.title = title
    if datetime.fromisoformat(updated_at) > datetime.fromisoformat(row.updated_at):
        row.updated_at = updated_at
    session.flush()
    return existing


def write_record_attempt(session, record_id, attempt: records.PracticeAttempt, updated_at, title, *, create):
    """写锁覆盖档案读取与尝试写入；删除后的旧访问不能重新创建档案。"""
    lock_records(session)
    row = session.get(PracticeRecord, record_id)
    if row is None:
        raise LookupError("这条练习记录已被删除，请重新进入练习")
    if (row.mode == "tapping") != isinstance(attempt, records.TappingAttempt):
        raise ValueError("尝试与档案的练习模式不匹配")
    records.check_attempts(RhythmExercise.model_validate(row.exercise), [attempt])
    return _save_attempt(session, row, attempt, updated_at, title, create=create)


def delete_record_archive(session, record_id):
    session.execute(delete(PracticeRecord).where(PracticeRecord.id == record_id))


def clear_record_archives(session):
    session.execute(delete(PracticeRecord))
