"""节奏助手的模型配置、出题和本会话练习查询。"""

from typing import Annotated, Literal
from uuid import uuid4

from pydantic import BaseModel, ConfigDict, Field, ValidationError
from pydantic_ai import Agent, RunContext, Tool, ToolFailed, ToolReturnPart
from pydantic_ai.models import Model
from pydantic_ai.settings import ModelSettings
from sqlalchemy import Engine
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from db.practice_record_queries import latest_practice_history
from domain.practice_records import PracticeHistoryPage
from domain.rhythm import RhythmExercise


class ExerciseDraft(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True, str_strip_whitespace=True)

    name: str = Field(
        min_length=1, max_length=100, description="简短题名，听写统一用“节奏听写”。"
    )
    mode: Literal["tapping", "dictation"]
    exercise: RhythmExercise


class AssistantExercise(ExerciseDraft):
    id: str


def create_rhythm_exercise(draft: ExerciseDraft) -> AssistantExercise:
    """生成一道可直接练习的题。击拍选 tapping，听写选 dictation。"""
    fields = dict(draft)
    if draft.mode == "dictation":
        fields["name"] = "节奏听写"
    return AssistantExercise(id=uuid4().hex, **fields)


def get_practice_history(
    ctx: RunContext[Engine],
    exercise_id: str | None = None,
    page: Annotated[int, Field(ge=1)] = 1,
) -> PracticeHistoryPage | None:
    """查询本会话指定题目的已保存练习，省略 ID 时查最近练过的题。第 1 页为最近 20 次，页内从旧到新。"""
    # 会话库恢复的工具结果是字典。只认出题成功后分配的 ID，不接受模型自行指定查询范围。
    exercises = {}
    for message in ctx.messages:
        for part in message.parts:
            if (
                not isinstance(part, ToolReturnPart)
                or part.tool_name != create_rhythm_exercise.__name__
            ):
                continue
            if part.outcome != "success":
                continue
            card = AssistantExercise.model_validate(part.content)
            if exercise_id is None or card.id == exercise_id:
                exercises[card.id, card.mode] = card.exercise
    if not exercises:
        return None
    try:
        with Session(ctx.deps) as session:
            return latest_practice_history(
                session, source="ai", exercises=exercises, page=page
            )
    except (SQLAlchemyError, ValidationError):
        raise ToolFailed("练习记录暂时无法读取。") from None


def create_rhythm_agent(
    model: Model | str = "deepseek:deepseek-flash",
) -> Agent[Engine, str]:
    return Agent(
        model,
        deps_type=Engine,
        defer_model_check=True,
        # DeepSeek 的 Chat Completions 用 thinking.type 关闭思考。
        model_settings=ModelSettings(extra_body={"thinking": {"type": "disabled"}}),
        tools=[
            create_rhythm_exercise,
            Tool(get_practice_history, ui_visibility="redacted"),
        ],
        instructions=(
            "你是节奏训练助手。用简明的纯文本解释节奏，给出可以跟着数拍或拍手的具体例子。"
            "用户要求出题或修改练习时，调用 create_rhythm_exercise，默认击拍、4/4 拍。"
            "按用户要求编写谱面，校验失败时按提示修正。成功后简短说明如何练习，不输出 JSON。每次调用生成一道题，小节数是题目的长度。"
            "用户询问练习表现或要求针对表现出题时，先调用 get_practice_history 重新查询，其他情况无需查成绩。"
            "指定题目时用本会话出题结果的 id，否则省略 exercise_id。翻页时沿用结果中的 exerciseId。"
            "查不到只说没有查到已保存的记录，读取失败要说明，不能推断没练过或拿别题代替。"
            "根据原始尝试给出具体建议。击拍 errorMs 负早正晚，eventIndex 从零开始，含休止符，三连音展开。"
            "区分主动停止和自然结束，没有判定明细时不推断早晚。"
            "听写结合用户作答和各小节判定分析，区分未完成、独立完成和查看答案后完成。"
            "听写出题时隐藏答案。分析听写时，只有对应尝试的 viewedAnswer 为 true 才能透露标准答案或具体节奏。"
        ),
    )
