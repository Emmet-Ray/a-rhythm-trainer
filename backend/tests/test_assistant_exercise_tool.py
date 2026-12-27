"""通过模拟模型验证出题工具的参数、重试和返回结果。"""

import asyncio
from datetime import UTC, datetime
from uuid import UUID

import pytest
from pydantic_ai.messages import (
    ModelResponse,
    TextPart,
    ToolCallPart,
    ToolReturnPart,
)
from pydantic_ai.models.function import FunctionModel

from assistant_fakes import arguments
from assistant.agent import rhythm_agent
from assistant.tools.propose_rhythm_exercise import ExerciseProposal, propose_rhythm_exercise


def invoke(*attempts):
    calls = iter(attempts)

    async def model(messages, info):
        tool = next(t for t in info.function_tools if t.name == "propose_rhythm_exercise")
        assert tool.sequential
        assert set(tool.parameters_json_schema["properties"]) == {
            "title", "description", "mode", "exercise"
        }
        args = next(calls, None)
        if args is None:
            return ModelResponse(parts=[TextPart("完成")])
        return ModelResponse(parts=[ToolCallPart(tool.name, args)])

    result = asyncio.run(rhythm_agent.run("出题", model=FunctionModel(model)))
    return [
        part
        for message in result.new_messages()
        for part in message.parts
        if isinstance(part, ToolReturnPart)
    ]


def test_tool_returns_result_without_session_storage():
    before = datetime.now(UTC)
    (result,) = invoke(arguments())
    assert result.outcome == "success"
    saved = result.content["generated_exercise"]
    identity = UUID(saved["id"])
    assert identity.version == 4
    created_at = datetime.fromisoformat(saved["created_at"])
    assert created_at.tzinfo == UTC
    assert before <= created_at <= datetime.now(UTC)
    assert saved == {
        **arguments(),
        "mode": "tapping",
        "id": identity.hex,
        "created_at": created_at.isoformat(),
    }


def test_each_call_returns_an_independent_exercise():
    proposal = ExerciseProposal.model_validate(arguments())
    first = asyncio.run(propose_rhythm_exercise(proposal))["generated_exercise"]
    second = asyncio.run(propose_rhythm_exercise(proposal))["generated_exercise"]
    assert first["id"] != second["id"]
    first["exercise"]["measures"][0]["elements"].clear()
    assert proposal.exercise == second["exercise"] == arguments()["exercise"]


def test_invalid_rhythm_returns_error_and_can_be_corrected():
    bad = arguments()
    bad["exercise"]["measures"][0]["elements"][0]["noteValue"] = "quarter"
    retry, result = invoke(bad, arguments())
    assert retry.outcome == "retried"
    assert "第 1 小节" in retry.model_response_str()
    assert result.outcome == "success"
    assert result.content["generated_exercise"]["exercise"] == arguments()["exercise"]


def test_programming_error_propagates(monkeypatch):
    def broken():
        raise RuntimeError("unexpected failure")

    monkeypatch.setattr("assistant.tools.propose_rhythm_exercise.uuid4", broken)
    with pytest.raises(RuntimeError, match="unexpected failure"):
        invoke(arguments())
