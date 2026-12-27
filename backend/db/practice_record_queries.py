"""练习档案的分页、筛选和统计；隐藏表结构、排序及历史查询约定。"""

from collections import Counter
from datetime import datetime, timedelta
from zoneinfo import ZoneInfo
from sqlalchemy import select, func, case, tuple_
from sqlalchemy.orm import Session
from domain.practice_records import (
    ActivityPoint, PracticeActivity, PracticeHistoryPage, PracticeOverview,
    PracticeTarget, RecordListPage, RecordSummary, RecordTotals,
)
from domain.rhythm import RhythmExercise, score_identity
from .practice_records import PracticeRecordRow as R, PracticeAttemptRow as A, find_record

# 旧记录可能同时带有两种时间。档案模式决定筛选、排序和统计使用的列。
attempt_time = case((R.mode == "tapping", A.completed_at), else_=A.started_at)


def _summary(session: Session, row: R) -> RecordSummary:
    total, passed, completed, independent, viewed = session.execute(select(
        func.count(), func.count().filter(A.passed.is_(True)),
        func.count(A.completed_at),
        func.count(A.completed_at).filter(A.viewed_answer.is_(False)),
        func.count().filter(A.viewed_answer.is_(True)),
    ).select_from(A).where(A.record_id == row.id)).one()
    return RecordSummary(
        id=row.id, source=row.source, exerciseId=row.exercise_id, mode=row.mode, title=row.title,
        exercise=row.exercise, startedAt=row.started_at, updatedAt=row.updated_at,
        attemptCount=total, completedCount=completed,
        passedCount=passed if row.mode == "tapping" else 0,
        independentCount=independent if row.mode == "dictation" else 0,
        viewedAnswerCount=viewed if row.mode == "dictation" else 0,
    )


def _attempt_page(session: Session, row: R, page: int, size: int) -> PracticeHistoryPage:
    summary = _summary(session, row)
    pages = max(1, (summary.attemptCount + size - 1) // size)
    page = min(page, pages)
    timestamp = A.completed_at if row.mode == "tapping" else A.started_at
    items = session.scalars(select(A).where(A.record_id == row.id)
        .order_by(func.julianday(timestamp).desc(), A.id.desc()).offset((page - 1) * size).limit(size)).all()
    return PracticeHistoryPage(
        record=summary, attempts=[item.to_attempt(row.mode) for item in reversed(items)],
        page=page, pages=pages, total=summary.attemptCount, pageSize=size,
    )


def record_totals(session: Session) -> RecordTotals:
    return RecordTotals(
        recordCount=session.scalar(select(func.count()).select_from(R)),
        attemptCount=session.scalar(select(func.count()).select_from(A)),
    )


def list_record_archives(session: Session, *, mode: str, page: int, page_size: int,
                        after: datetime | None, before: datetime, tz: ZoneInfo) -> RecordListPage:
    """同一筛选用于列表和全量尝试统计；详情与各档案摘要保持全部历史口径。"""
    conditions = [func.julianday(attempt_time) <= func.julianday(before.isoformat())]
    if after is not None:
        conditions.append(func.julianday(attempt_time) >= func.julianday(after.isoformat()))
    if mode != "all":
        conditions.append(R.mode == mode)
    matching = select(A.record_id.label("record_id"), func.max(func.julianday(attempt_time)).label("latest"))\
        .join(R, A.record_id == R.id).where(*conditions).group_by(A.record_id).subquery()
    total = session.scalar(select(func.count()).select_from(matching))
    pages = max(1, (total + page_size - 1) // page_size)
    page = min(page, pages)
    rows = session.scalars(select(R).join(matching, R.id == matching.c.record_id)
        .order_by(matching.c.latest.desc(), R.id.desc()).offset((page - 1) * page_size).limit(page_size)).all()
    is_tapping = R.mode == "tapping"
    is_dictation = R.mode == "dictation"
    count, tapping, passed, dictation, completed, independent = session.execute(select(
        func.count(), func.count().filter(is_tapping),
        func.count().filter(is_tapping, A.passed.is_(True)),
        func.count().filter(is_dictation),
        func.count(A.completed_at).filter(is_dictation),
        func.count(A.completed_at).filter(is_dictation, A.viewed_answer.is_(False)),
    ).select_from(A).join(R).where(*conditions)).one()
    # 只读时间列计算本地日历日，正确处理历史夏令时，不读取尝试 JSON
    dates = session.scalars(select(attempt_time).select_from(A).join(R).where(*conditions))
    daily = Counter(datetime.fromisoformat(value.replace("Z", "+00:00")).astimezone(tz).date() for value in dates)
    activity = _activity(daily, after.astimezone(tz).date() if after else None, before.astimezone(tz).date())
    return RecordListPage(
        records=[_summary(session, row) for row in rows], page=page, pages=pages,
        total=total, pageSize=page_size, activity=activity,
        overview=PracticeOverview(
            count=count, days=len(daily), tappingCount=tapping, passedCount=passed,
            passRate=int(passed / tapping * 100 + .5) if tapping else None,
            dictationCount=dictation, completedCount=completed, independentCount=independent,
        ),
    )


def _activity(daily, start, end) -> PracticeActivity:
    """与概览共用本地日期口径；补零，超过 90 天按月汇总，避免长历史挤成不可读的日柱。"""
    start = start or min(daily, default=end)
    monthly = (end - start).days >= 90
    counts = Counter()
    for day, count in daily.items():
        counts[day.replace(day=1) if monthly else day] += count
    cursor = start.replace(day=1) if monthly else start
    points = []
    while cursor <= end:
        points.append(ActivityPoint(date=cursor.isoformat(), count=counts[cursor]))
        if monthly:
            if cursor.year == 9999 and cursor.month == 12:
                break
            cursor = cursor.replace(year=cursor.year + cursor.month // 12, month=cursor.month % 12 + 1)
        else:
            if cursor == end:
                break
            cursor += timedelta(days=1)
    return PracticeActivity(unit="month" if monthly else "day", points=points)


def lookup_record_history(session: Session, target: PracticeTarget) -> PracticeHistoryPage | None:
    row = find_record(session, target)
    if row is None:
        return None
    return _attempt_page(session, row, 1, 20)


def latest_practice_history(
    session: Session, *, source: str, exercises: dict[tuple[str, str], RhythmExercise], page: int,
) -> PracticeHistoryPage | None:
    """在给定的 (题目 ID, 模式) 和谱面中，选择最近有练习活动的档案。"""
    candidates = session.scalars(select(R).where(
        R.source == source, tuple_(R.exercise_id, R.mode).in_(list(exercises)),
    ).order_by(func.julianday(R.updated_at).desc(), R.id.desc()))
    for row in candidates:
        exercise = exercises[row.exercise_id, row.mode]
        if score_identity(row.exercise) == score_identity(exercise):
            return _attempt_page(session, row, page, 20)
    return None


def query_record_progress(session: Session, targets: list[PracticeTarget]) -> list[RecordSummary | None]:
    rows = (find_record(session, t) for t in targets)
    return [_summary(session, row) if row is not None else None for row in rows]


def read_record_archive(session: Session, record_id: str, *, page: int, page_size: int) -> PracticeHistoryPage:
    row = session.get(R, record_id)
    if row is None:
        raise LookupError("这条练习记录已被删除")
    return _attempt_page(session, row, page, page_size)
