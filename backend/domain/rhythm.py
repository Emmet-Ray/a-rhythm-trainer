"""节奏谱面、作答草稿与音乐规则，与前端 RhythmModel 共用同一数据格式。"""

from typing import Annotated, Literal, Self

from pydantic import BaseModel, ConfigDict, Field, TypeAdapter, ValidationError, field_validator, model_validator
from pydantic.experimental.missing_sentinel import MISSING

MAX_MEASURES = 64
TICKS_PER_QUARTER = 24
_NOTE_TICKS = {"whole": 96, "half": 48, "quarter": 24, "eighth": 12, "sixteenth": 6}


class RhythmModel(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)


class TimeSignature(RhythmModel):
    """支持 2/4、3/4、4/4 和 6/8。6/8 每小节总时值为六个八分音符。"""

    beats: Literal[2, 3, 4, 6]
    beatType: Literal[4, 8]

    @field_validator("beats", "beatType", mode="before")
    @classmethod
    def integer_meter(cls, value: object) -> int:
        if type(value) is not int:
            raise ValueError("拍号须使用整数。")
        return value

    @model_validator(mode="after")
    def supported(self) -> Self:
        if (self.beats == 6) != (self.beatType == 8):
            raise ValueError("目前只支持 2/4、3/4、4/4、6/8 拍。")
        return self

    @property
    def ticks(self) -> int:
        return self.beats * TICKS_PER_QUARTER * 4 // self.beatType


class TimedEvent(RhythmModel):
    noteValue: Literal["whole", "half", "quarter", "eighth", "sixteenth"]
    dots: int = Field(default=0, ge=0, le=1)

    @property
    def ticks(self) -> int:
        return _NOTE_TICKS[self.noteValue] * (2 + self.dots) // 2


class Note(TimedEvent):
    kind: Literal["note"]
    tieFromPrevious: Literal[True] | MISSING = MISSING

    @field_validator("tieFromPrevious", mode="before")
    @classmethod
    def validate_tie(cls, value: object) -> bool:
        # Literal[True] 也会匹配整数 1，谱面只允许省略或显式 true。
        if value is not True:
            raise ValueError("跨小节延音标记必须为 true。")
        return True


class Rest(TimedEvent):
    kind: Literal["rest"]


class TripletNote(RhythmModel):
    kind: Literal["note"]
    noteValue: Literal["eighth"]
    dots: int = Field(default=0, ge=0, le=0)


class Triplet(RhythmModel):
    """小三连共占一个四分音符。"""

    kind: Literal["triplet"]
    notes: list[TripletNote] = Field(min_length=3, max_length=3)

    @property
    def ticks(self) -> int:
        return TICKS_PER_QUARTER


RhythmElement = Annotated[Note | Rest | Triplet, Field(discriminator="kind")]
# 最长一小节是 4/4，最多放 16 个十六分音符。
Elements = Annotated[list[RhythmElement], Field(max_length=16)]
_draft = TypeAdapter(Elements, config=ConfigDict(strict=True))


def measure_ticks(elements: list[RhythmElement], signature: TimeSignature, *, draft: bool) -> int:
    if any(isinstance(event, Note) and event.tieFromPrevious is True for event in elements[1:]):
        raise ValueError("跨小节延音只能标在首音。")
    total = sum(event.ticks for event in elements)
    if total > signature.ticks or (not draft and total < signature.ticks):
        requirement = "不能超过" if draft else "必须恰好"
        raise ValueError(
            f"小节{requirement} {signature.beats} 拍。"
            f"按八分音符计，当前总时值为 {total / _NOTE_TICKS['eighth']:g}，"
            f"小节容量为 {signature.ticks / _NOTE_TICKS['eighth']:g}。"
        )
    return total


class Measure(RhythmModel):
    elements: Elements = Field(min_length=1)


class RhythmExercise(RhythmModel):
    """完整谱面，每小节必须恰好填满。延音仅能连接相邻小节的普通音符。"""

    timeSignature: TimeSignature
    measures: list[Measure] = Field(min_length=1, max_length=MAX_MEASURES)

    @model_validator(mode="after")
    def validate_music(self) -> Self:
        previous = None
        errors = []
        for index, measure in enumerate(self.measures, 1):
            first = measure.elements[0]
            try:
                measure_ticks(measure.elements, self.timeSignature, draft=False)
                if isinstance(first, Note) and first.tieFromPrevious is True and not isinstance(previous, Note):
                    raise ValueError("延音需要前一小节以普通音符结束。")
            except ValueError as error:
                errors.append(f"第 {index} 小节：{error}")
            previous = measure.elements[-1]
        if errors:
            raise ValueError("\n".join(errors))
        return self


def parse_rhythm_exercise(value: object) -> dict:
    """返回独立副本，保留未填附点与显式零附点的区别。"""
    try:
        return RhythmExercise.model_validate(value).model_dump(exclude_unset=True)
    except ValidationError as error:
        # 题库 API 直接显示此消息，不把原始谱面和 Pydantic 调试信息传给用户。
        issue = error.errors(include_input=False)[0]
        if issue["type"] == "value_error":
            raise ValueError(str(issue["ctx"]["error"])) from None
        raise ValueError("练习结构、拍号或节奏元素无效。") from None


def parse_rhythm_elements(elements, signature):
    """校验一小节作答草稿，允许空白和欠拍。"""
    events = _draft.validate_python(elements)
    total = measure_ticks(events, TimeSignature.model_validate(signature), draft=True)
    return _draft.dump_python(events, exclude_unset=True), total


def score_identity(exercise):
    """比较合法的规范化谱面；无附点的两种写法视为相同，不另存指纹。"""
    if not isinstance(exercise, RhythmExercise):
        exercise = RhythmExercise.model_validate(exercise)
    return exercise.model_dump(exclude_defaults=True)
