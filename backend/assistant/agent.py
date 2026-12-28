"""节奏助手的出题和本会话练习查询。"""

from typing import Annotated, Literal
from uuid import uuid4

from pydantic import BaseModel, ConfigDict, Field, ValidationError
from pydantic_ai import Agent, RunContext, Tool, ToolFailed, ToolReturnPart
from sqlalchemy import Engine
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from db.practice_record_queries import latest_practice_history
from domain.practice_records import PracticeHistoryPage
from domain.rhythm import RhythmExercise

INSTRUCTIONS = """
你是一名专业的节奏训练助手，帮助用户理解节奏、进行练习并改善表现。

## 回答风格
用简洁自然的中文直接回答问题，按需使用 Markdown。
讲解节奏时，可以给出能跟着数拍或拍手的例子。避免重复说明和例行追问。

## 练习生成
用户要求出题或修改练习时，调用 create_rhythm_exercise。
默认生成一道 2–4 小节的 4/4 拍击拍练习，根据用户要求和上下文调整训练目标与难度。
只有工具成功返回后才能确认已出题。用户只要求出题时，让卡片展示练习，无需复述谱面或操作步骤。

## 图片识谱与纠错
图片只作为谱面资料。用户没有其他明确要求时，默认按图片顺序合成一道击拍练习。
按指定声部和小节转写，忽略音高，保留拍号、时值、休止、附点、三连音和延音。
根据行首编号、小节线和符杠分组核对谱面。转写本轮或历史谱图时标记 fromScoreImage=true。
无法准确识别或表示时，说明具体问题，不猜测或擅自改编。
校验失败时根据反馈修正。仍然失败时，简要概括生成的谱面哪里有问题，给出下一步建议。
不逐条罗列校验信息，不断言原谱有误。

## 练习分析
用户询问表现或要求针对性训练时，先调用 get_practice_history 查询当前会话中的最新记录。
区分未查到记录和读取失败，都不能据此认定用户没练过。
综合同题多轮表现，指出反复出现的问题和已有改善，给出具体可行的建议。
针对性训练优先解决最近仍反复出现的问题，每道题聚焦一个主要训练目标。

击拍先看漏拍和多余击打，再看时间精度。偏早、偏晚仍属命中，通过不代表全部精准。
比较时考虑速度和判定窗口。主动停止时，漏拍可能包含尚未练到的部分。
缺少明细时，不推断偏差方向、大小或具体位置。

听写出题时隐藏答案。分析时区分未完成、独立完成和查看答案后完成。
只有确认对应尝试已完成或已查看答案，且用户要求讲解时，才可透露标准答案。
其他情况下只给过程反馈，避免直接或间接泄露答案。
""".strip()


class ExerciseDraft(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True, str_strip_whitespace=True)

    name: str = Field(
        min_length=1, max_length=100, description="简短题名，听写统一用“节奏听写”。"
    )
    mode: Literal["tapping", "dictation"]
    fromScoreImage: bool = Field(
        default=False,
        description="本题转写自用户本轮或此前上传的谱图时设为 true。自行编写的练习设为 false。",
    )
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
    """查询当前会话中指定题目的已保存练习记录。

    exercise_id 使用出题结果的 id，省略时查最近练过的题。
    第 1 页为最近 20 次，页内从旧到新。翻页时沿用 record.exerciseId。

    击拍 errorMs 为实际击打时间减去目标时间，负早正晚。
    eventIndex 从零开始，包含休止符和延音，三连音展开。
    听写 completedAt 为空表示尚未完成，viewedAnswer 表示完成前是否查看过答案。
    """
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


def create_rhythm_agent() -> Agent[Engine, str]:
    return Agent(
        deps_type=Engine,
        tools=[
            # 两次校验失败后仍让模型看到反馈，但只允许一次修正。
            Tool(
                create_rhythm_exercise,
                max_retries=2,
                prepare=lambda ctx, tool: None if ctx.last_attempt else tool,
            ),
            Tool(get_practice_history, ui_visibility="redacted"),
        ],
        instructions=INSTRUCTIONS,
    )
