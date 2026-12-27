"""练习档案、尝试和查询结果。每次尝试保存本轮事实，谱面由所属档案提供。"""

from collections import Counter
from collections.abc import Sequence
from datetime import datetime
from typing import Annotated, Literal, Self

from pydantic import AfterValidator, BaseModel, ConfigDict, Field, PositiveFloat, model_validator
from pydantic.experimental.missing_sentinel import MISSING

from domain.rhythm import Elements, Note, RhythmExercise, Triplet, measure_ticks


def _timestamp(value: str) -> str:
    # 保留客户端的时区和毫秒表示，读回同一条记录时不改变时间字符串。
    if datetime.fromisoformat(value).tzinfo is None:
        raise ValueError("记录时间必须包含时区")
    return value


Timestamp = Annotated[str, AfterValidator(_timestamp), Field(json_schema_extra={"format": "date-time"})]
NonBlank = Annotated[str, Field(pattern=r"\S")]
Count = Annotated[int, Field(ge=0, le=2**53 - 1)]  # 浏览器安全整数范围


class PracticeModel(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True, allow_inf_nan=False)


class TimingWindows(PracticeModel):
    perfectMs: float = Field(ge=0)
    hitMs: PositiveFloat

    @model_validator(mode="after")
    def check_windows(self) -> Self:
        if self.perfectMs > self.hitMs:
            raise ValueError("精准窗口不能大于命中窗口")
        return self


class TargetEvent(PracticeModel):
    targetIndex: Count
    eventIndex: Count


class Hit(TargetEvent):
    kind: Literal["hit"]
    grade: Literal["perfect", "early", "late"]
    tapOffsetMs: float
    errorMs: float


class Miss(TargetEvent):
    kind: Literal["miss"]


class WrongTap(PracticeModel):
    kind: Literal["wrongTap"]
    tapOffsetMs: float


TimingEvent = Annotated[Hit | Miss | WrongTap, Field(discriminator="kind")]


class TappingDetails(PracticeModel):
    stopped: bool
    timingEvents: list[TimingEvent]


class TappingAttempt(PracticeModel):
    id: NonBlank
    completedAt: Timestamp
    bpm: PositiveFloat
    metronomeEnabled: bool | MISSING = MISSING
    timingWindows: TimingWindows
    targetCount: Count
    hitCount: Count
    missCount: Count
    wrongTapCount: Count
    passed: bool
    details: TappingDetails | MISSING = MISSING

    @model_validator(mode="after")
    def check_result(self) -> Self:
        if self.hitCount + self.missCount != self.targetCount:
            raise ValueError("命中和漏拍总数与目标数不一致")
        clean = self.missCount == self.wrongTapCount == 0
        if self.details is MISSING:
            # 省略明细的记录无法区分全命中后主动停止和自然结束。
            if self.passed and not clean:
                raise ValueError("漏拍或误拍时不能通过")
            return self
        counts = Counter()
        for event in self.details.timingEvents:
            counts[event.kind] += 1
            if isinstance(event, Hit):
                grade = "early" if event.errorMs < 0 else "late"
                if abs(event.errorMs) <= self.timingWindows.perfectMs:
                    grade = "perfect"
                if event.grade != grade:
                    raise ValueError("命中等级与击拍偏差不一致")
        if (counts["hit"], counts["miss"], counts["wrongTap"]) != (self.hitCount, self.missCount, self.wrongTapCount):
            raise ValueError("击拍明细与汇总次数不一致")
        if self.passed != (clean and not self.details.stopped):
            raise ValueError("通过状态与击拍结果不一致")
        return self


class DictationMeasure(PracticeModel):
    questionPlayCount: Count
    verificationCount: Count
    verdict: Literal["unchecked", "correct", "incorrect"]

    @model_validator(mode="after")
    def check_verdict(self) -> Self:
        if self.verdict != "unchecked" and not self.verificationCount:
            raise ValueError("未验证的小节不能有判定结果")
        return self


class PlaybackSetting(PracticeModel):
    bpm: PositiveFloat
    metronomeEnabled: bool
    count: Count = Field(gt=0)


class DictationAttempt(PracticeModel):
    id: NonBlank
    startedAt: Timestamp
    completedAt: Timestamp | None
    viewedAnswer: bool
    measures: list[DictationMeasure] = Field(min_length=1)
    playbackSettings: list[PlaybackSetting] | MISSING = MISSING
    answerMeasures: list[Elements] | MISSING = MISSING

    @model_validator(mode="after")
    def check_completion(self) -> Self:
        if (self.completedAt is not None) != all(m.verdict == "correct" for m in self.measures):
            raise ValueError("所有小节正确时才完成听写")
        if self.completedAt and datetime.fromisoformat(self.completedAt) < datetime.fromisoformat(self.startedAt):
            raise ValueError("完成时间不能早于开始时间")
        return self

    def check_score(self, exercise: RhythmExercise) -> None:
        if len(self.measures) != len(exercise.measures):
            raise ValueError("听写小节数与题目不匹配")
        if self.answerMeasures is not MISSING:
            if len(self.answerMeasures) != len(self.measures):
                raise ValueError("作答小节数与题目不匹配")
            for elements in self.answerMeasures:
                measure_ticks(elements, exercise.timeSignature, draft=True)


PracticeAttempt = TappingAttempt | DictationAttempt


def _tap_targets(exercise: RhythmExercise) -> dict[int, int]:
    """目标编号只数需要敲击的音，谱面事件编号还包括休止符和延音。"""
    events = (
        event for bar in exercise.measures for element in bar.elements
        for event in (element.notes if isinstance(element, Triplet) else [element])
    )
    indices = (
        i for i, event in enumerate(events)
        if event.kind == "note" and not (isinstance(event, Note) and event.tieFromPrevious is True)
    )
    return dict(enumerate(indices))


def check_attempts(exercise: RhythmExercise, attempts: Sequence[PracticeAttempt]) -> None:
    """创建档案和增量写入共用谱面约束，每批只展开一次击拍目标。"""
    targets = None
    for attempt in attempts:
        if isinstance(attempt, DictationAttempt):
            attempt.check_score(exercise)
        elif attempt.details is not MISSING:
            if targets is None:
                targets = _tap_targets(exercise)
            judged = {e.targetIndex: e.eventIndex for e in attempt.details.timingEvents if isinstance(e, TargetEvent)}
            if attempt.targetCount != len(targets) or judged != targets:
                raise ValueError("每个击拍目标必须对应谱面上唯一的命中或漏拍")


class PracticeTarget(PracticeModel):
    source: Literal["preset", "random", "custom", "ai"]
    exerciseId: NonBlank
    mode: Literal["tapping", "dictation"]
    exercise: RhythmExercise


class RecordMetadata(PracticeTarget):
    id: NonBlank
    title: NonBlank
    startedAt: Timestamp
    updatedAt: Timestamp


class RecordBase[T: PracticeAttempt](RecordMetadata):
    attempts: list[T] = Field(min_length=1)

    @model_validator(mode="after")
    def check_attempts(self) -> Self:
        if len({a.id for a in self.attempts}) != len(self.attempts):
            raise ValueError("尝试 ID 不能重复")
        check_attempts(self.exercise, self.attempts)
        return self


class TappingRecord(RecordBase[TappingAttempt]):
    mode: Literal["tapping"]


class DictationRecord(RecordBase[DictationAttempt]):
    mode: Literal["dictation"]


PracticeRecord = Annotated[TappingRecord | DictationRecord, Field(discriminator="mode")]


class RecordSummary(RecordMetadata):
    attemptCount: Count
    passedCount: Count
    completedCount: Count
    independentCount: Count
    viewedAnswerCount: Count


class RecordTotals(PracticeModel):
    recordCount: Count
    attemptCount: Count


class Page(PracticeModel):
    page: int = Field(ge=1)
    pages: int = Field(ge=1)
    total: Count
    pageSize: int = Field(ge=1)


class PracticeHistoryPage(Page):
    """同一档案的一页尝试，摘要覆盖该档案的全部历史。"""

    record: RecordSummary
    attempts: list[TappingAttempt] | list[DictationAttempt]


class PracticeOverview(PracticeModel):
    count: Count
    days: Count
    tappingCount: Count
    passedCount: Count
    passRate: int | None
    dictationCount: Count
    completedCount: Count
    independentCount: Count


class ActivityPoint(PracticeModel):
    date: str
    count: Count


class PracticeActivity(PracticeModel):
    unit: Literal["day", "month"]
    points: list[ActivityPoint]


class RecordListPage(Page):
    records: list[RecordSummary]
    activity: PracticeActivity
    overview: PracticeOverview
