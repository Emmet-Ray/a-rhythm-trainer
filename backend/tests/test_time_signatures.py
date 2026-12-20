from copy import deepcopy
import pytest
from fastapi.testclient import TestClient
from main import create_app
from domain.rhythm import parse_rhythm_exercise, parse_rhythm_elements
from assistant.tools.propose_rhythm_exercise import GeneratedExercise
from test_local_data import record


def score(beats):
    return {"timeSignature": {"beats": beats, "beatType": 4}, "measures": [
        {"elements": [{"kind": "note", "noteValue": "quarter"}] * beats}]}


@pytest.mark.parametrize("beats", [2, 3, 4])
def test_model_ai_and_draft_capacity(beats):
    content = score(beats)
    assert parse_rhythm_exercise(content) == content
    proposal = GeneratedExercise({"title": "练习", "description": "节奏训练", "exercise": content})
    assert proposal.snapshot()["exercise"] == content
    assert parse_rhythm_elements([], content["timeSignature"]) == ([], 0)
    for count in [beats - 1, beats + 1]:
        invalid = deepcopy(content)
        invalid["measures"][0]["elements"] = [{"kind": "rest", "noteValue": "quarter"}] * count
        with pytest.raises(ValueError):
            parse_rhythm_exercise(invalid)
    with pytest.raises(ValueError):
        parse_rhythm_elements([{"kind": "note", "noteValue": "quarter"}] * (beats + 1), content["timeSignature"])


@pytest.mark.parametrize("beats", [2, 3, 4])
@pytest.mark.parametrize("mode", ["tapping", "dictation"])
def test_save_reopen_edit_and_fixed_meter(beats, mode):
    with TestClient(create_app(), headers={"Origin": "http://localhost:5173"}) as client:
        content = score(beats)
        response = client.post("/api/custom-exercises", json={"name": "题目", "mode": mode, "exercise": content})
        assert response.status_code == 201, response.text
        path = "/api/custom-exercises/" + response.json()["id"]
        assert client.get(path).json()["exercise"] == content
        content["measures"][0]["elements"][0]["kind"] = "rest"
        assert client.put(path, json={"name": "修改", "exercise": content}).status_code == 200
        other = score(2 if beats != 2 else 3)
        assert client.put(path, json={"name": "不应修改", "exercise": other}).status_code == 422
        assert client.get(path).json()["exercise"] == content
        assert client.get(path).json()["name"] == "修改"


@pytest.mark.parametrize("beats", [2, 3, 4])
def test_dictation_record_roundtrip_and_overflow(beats):
    with TestClient(create_app(), headers={"Origin": "http://localhost:5173"}) as client:
        item = record()
        item["exercise"] = score(beats)
        item["attempts"][0]["answerMeasures"] = [[{"kind": "note", "noteValue": "quarter"}]]
        response = client.post("/api/local-data/records", json=item)
        assert response.status_code == 200, response.text
        result = client.get("/api/local-data/records/" + response.json()["id"])
        assert result.status_code == 200
        assert result.json()["record"]["exercise"]["timeSignature"]["beats"] == beats
        item["id"] = "overflow"
        item["attempts"][0]["answerMeasures"][0] *= beats + 1
        assert client.post("/api/local-data/records", json=item).status_code == 422


def test_six_eight_capacity_and_meter_pairs():
    signature = {"beats": 6, "beatType": 8}
    eighth = {"kind": "note", "noteValue": "eighth"}
    content = {"timeSignature": signature, "measures": [{"elements": [eighth] * 6}]}
    assert parse_rhythm_exercise(content) == content
    assert parse_rhythm_elements([eighth] * 5, signature)[1] == 60
    with pytest.raises(ValueError):
        parse_rhythm_elements([eighth] * 7, signature)
    for beats, unit in [(6, 4), (3, 8), (6.0, 8)]:
        with pytest.raises(ValueError):
            parse_rhythm_elements([], {"beats": beats, "beatType": unit})


def test_cross_bar_tie_and_record_targets():
    note = {"kind": "note", "noteValue": "half", "dots": 1}
    tied = {**note, "tieFromPrevious": True}

    def bars(*notes):
        return {"timeSignature": {"beats": 3, "beatType": 4},
                "measures": [{"elements": [n]} for n in notes]}

    for invalid in (bars(tied), bars({**note, "kind": "rest"}, tied),
                    bars(note, {**tied, "kind": "rest"}), bars(note, {**tied, "tieFromPrevious": 1})):
        with pytest.raises(ValueError):
            parse_rhythm_exercise(invalid)
    item = record()
    item.update(source="preset", mode="tapping", exercise=bars(note, tied, note), attempts=[{
        "id": "tap", "bpm": 60, "completedAt": item["updatedAt"],
        "timingWindows": {"perfectMs": 50, "hitMs": 150},
        "targetCount": 2, "hitCount": 0, "missCount": 2, "wrongTapCount": 0, "passed": False,
        "details": {"stopped": False, "timingEvents": [
            {"kind": "miss", "targetIndex": 0, "eventIndex": 0},
            {"kind": "miss", "targetIndex": 1, "eventIndex": 2},
        ]},
    }])
    with TestClient(create_app(), headers={"Origin": "http://localhost:5173"}) as client:
        result = client.post("/api/local-data/records", json=item)
        assert result.status_code == 200, result.text
        saved = client.get("/api/local-data/records/" + result.json()["id"])
        assert saved.json()["record"]["exercise"] == item["exercise"]
