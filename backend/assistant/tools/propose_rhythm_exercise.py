"""节奏练习的参数校验与生成工具。"""

from datetime import UTC, datetime
from typing import Literal
from uuid import uuid4

from pydantic import BaseModel, ConfigDict, Field, field_validator

from domain.rhythm import parse_rhythm_exercise


class ExerciseProposal(BaseModel):
    """模型提供的候选内容。音乐规则复用领域解析器，ID 和时间不接受外部输入。"""

    model_config = ConfigDict(extra="forbid", strict=True, str_strip_whitespace=True)
    title: str = Field(
        min_length=1,
        max_length=100,
        description="简短的练习名称，不附加拍号、小节数或候选等状态标签。",
    )
    mode: Literal["tapping", "dictation"] = Field(
        default="tapping",
        description="用户要求出听写题时必须为 dictation，默认隐藏谱面；其他练习为 tapping。听写标题和说明只能给通用信息，不得透露自行选用的时值、附点、休止、三连音、数量或所在小节等答案线索。",
    )
    description: str = Field(min_length=1, max_length=1000)
    exercise: dict = Field(
        description=(
            "格式为 {timeSignature: {beats: 4, beatType: 4}, measures: [{elements: [...]}]}。"
            '拍号支持 2/4、3/4、4/4、6/8，每小节填满 beats 个 beatType 分音符。编辑已有题目时保持页面拍号，新建时遵循用户选择，未指定则用 4/4。普通元素为 {kind: "note" 或 "rest", '
            'noteValue: "whole"、"half"、"quarter"、"eighth" 或 "sixteenth", dots: 0 或 1（可省略）}。'
            '小三连为 {kind: "triplet", notes: 三个无附点 eighth 音符}。'
        )
    )

    @field_validator("exercise")
    @classmethod
    def validate_exercise(cls, value: dict) -> dict:
        return parse_rhythm_exercise(value)


async def propose_rhythm_exercise(proposal: ExerciseProposal) -> dict:
    """生成一份可试听和练习的完整 2/4、3/4、4/4 或 6/8 节奏练习；每小节必须填满所选拍号。不会自动应用或保存到题库。"""
    return {
        "generated_exercise": {
            **proposal.model_dump(mode="json"),
            "id": uuid4().hex,
            "created_at": datetime.now(UTC).isoformat(),
        }
    }
