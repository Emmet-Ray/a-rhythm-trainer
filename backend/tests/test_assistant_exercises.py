"""生成练习输入边界；无需模型、HTTP 或数据库。"""

from copy import deepcopy

import pytest
from pydantic import ValidationError

from assistant.tools.propose_rhythm_exercise import ExerciseProposal


def candidate():
    return {
        "title": "  四分音符入门  ",
        "description": "  练习稳定击拍。  ",
        "exercise": {
            "timeSignature": {"beats": 4, "beatType": 4},
            "measures": [{"elements": [{"kind": "note", "noteValue": "quarter"} for _ in range(4)]}],
        },
    }


def test_text_fields_are_normalized():
    proposal = ExerciseProposal.model_validate(candidate())
    assert proposal.title == "四分音符入门"
    assert proposal.description == "练习稳定击拍。"


@pytest.mark.parametrize("patch", [
    {"title": " "}, {"title": 123}, {"title": "题" * 101},
    {"description": ""}, {"description": "说" * 1001},
    {"id": "model-chosen"}, {"created_at": "2026-01-01"},
    {"mode": "unknown"}, {"exercise": []},
])
def test_invalid_outer_fields_rejected(patch):
    with pytest.raises(ValidationError):
        ExerciseProposal.model_validate({**candidate(), **patch})


@pytest.mark.parametrize("count", [3, 5])
def test_underfull_and_overfull_measure_report_location(count):
    value = candidate()
    value["exercise"]["measures"].append({"elements": [{"kind": "note", "noteValue": "quarter"}] * count})
    with pytest.raises(ValidationError, match=r"第 2 小节：小节.*4 拍"):
        ExerciseProposal.model_validate(value)


def test_domain_rules_support_dots_rests_and_triplets():
    value = candidate()
    value["exercise"]["measures"][0]["elements"] = [
        {"kind": "rest", "noteValue": "quarter", "dots": 1},
        {"kind": "note", "noteValue": "eighth"},
        {"kind": "triplet", "notes": [{"kind": "note", "noteValue": "eighth"}] * 3},
        {"kind": "note", "noteValue": "quarter"},
    ]
    assert ExerciseProposal.model_validate(value).exercise == value["exercise"]


def test_proposal_is_independent_of_input():
    value = candidate()
    original = deepcopy(value)
    proposal = ExerciseProposal.model_validate(value)
    assert value == original
    value["exercise"]["measures"].clear()
    assert proposal.exercise == original["exercise"]


def test_mode_defaults_to_tapping_and_preserves_dictation():
    assert ExerciseProposal.model_validate(candidate()).mode == "tapping"
    assert ExerciseProposal.model_validate({**candidate(), "mode": "dictation"}).mode == "dictation"
