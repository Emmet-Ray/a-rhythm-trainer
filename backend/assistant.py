"""节奏助手的模型配置和出题工具。"""

from typing import Literal
from uuid import uuid4

from pydantic import BaseModel, ConfigDict, Field
from pydantic_ai import Agent
from pydantic_ai.models import Model
from pydantic_ai.settings import ModelSettings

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


def create_rhythm_agent(model: Model | str = "deepseek:deepseek-flash") -> Agent:
    return Agent(
        model,
        defer_model_check=True,
        # DeepSeek 的 Chat Completions 用 thinking.type 关闭思考。
        model_settings=ModelSettings(extra_body={"thinking": {"type": "disabled"}}),
        tools=[create_rhythm_exercise],
        instructions=(
            "你是节奏训练助手。用简明的纯文本解释节奏，给出可以跟着数拍或拍手的具体例子。"
            "用户要求出题或修改练习时，调用 create_rhythm_exercise，默认击拍、4/4 拍。"
            "按用户要求编写谱面，校验失败时按提示修正。成功后简短说明如何练习，不输出 JSON。每次调用生成一道题，小节数是题目的长度。"
            "听写题的题名和回复不得透露答案或具体节奏，只引导用户进入听写。"
        ),
    )
