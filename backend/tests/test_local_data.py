"""单人实例迁移与写入：临时库、无真实数据或模型调用。"""

import json

import pytest
from alembic import command
from fastapi.testclient import TestClient
from sqlalchemy import text
from sqlalchemy.exc import IntegrityError

from main import create_app
from db.database import create_database_engine
from db.initialize import initialize_database
from test_custom_exercises import exercise

ORIGIN = {"Origin": "http://localhost:5173"}


@pytest.fixture
def client():
    with TestClient(create_app(), headers=ORIGIN) as value:
        yield value


def record():
    return {
        "id": "record-1",
        "exerciseId": "old",
        "title": "旧练习",
        "source": "custom",
        "mode": "dictation",
        "exercise": exercise(),
        "startedAt": "2026-10-01T00:00:00Z",
        "updatedAt": "2026-10-01T00:00:00Z",
        "attempts": [
            {
                "id": "answer-1",
                "startedAt": "2026-10-01T00:00:00Z",
                "completedAt": None,
                "viewedAnswer": False,
                "measures": [
                    {
                        "questionPlayCount": 1,
                        "verificationCount": 0,
                        "verdict": "unchecked",
                    }
                ],
            }
        ],
    }


def create(client, item=None):
    result = client.post('/api/local-data/records', json=item or record())
    assert result.status_code == 200, result.text
    return result.json()['id']


def body(item):
    return {'attempt': item['attempts'][0], 'title': item['title'], 'updatedAt': item['updatedAt']}


def detail(client, id='record-1'):
    result = client.get('/api/local-data/records/' + id)
    assert result.status_code == 200, result.text
    return result.json()


def test_create_retry_and_update_are_separate(client):
    item = record()
    create(client, item)
    create(client, item)
    item['attempts'][0]['measures'][0]['questionPlayCount'] = 3
    assert client.put('/api/local-data/records/record-1/attempts/answer-1', json=body(item)).status_code == 200
    create(client)  # 迟到的创建重试不能覆盖后来的更新
    assert detail(client)['total'] == 1
    assert detail(client)['attempts'][0]['measures'][0]['questionPlayCount'] == 3
    assert client.put('/api/local-data/records/record-1/attempts/missing', json={**body(item), 'attempt': {**item['attempts'][0], 'id': 'missing'}}).status_code == 404
    assert detail(client)['total'] == 1


def test_same_score_reuses_archive_changed_score_creates_new(client):
    create(client)
    same = record()
    same['id'] = 'another'
    same['attempts'][0]['id'] = 'answer-2'
    same['exercise']['measures'][0]['elements'][0]['dots'] = 0
    assert create(client, same) == 'record-1'
    assert detail(client)['total'] == 2
    changed = record()
    changed['id'] = 'changed'
    changed['attempts'][0]['id'] = 'answer-3'
    changed['exercise']['measures'][0]['elements'] = [{'kind':'note','noteValue':'half'}]*2
    assert create(client, changed) == 'changed'
    assert client.get('/api/local-data/records/summary').json() == {'recordCount':2,'attemptCount':3}


def test_deleted_archive_rejects_old_updates_and_new_attempts(client):
    create(client)
    assert client.delete('/api/local-data/records/record-1').status_code == 200
    assert client.put('/api/local-data/records/record-1/attempts/answer-1', json=body(record())).status_code == 404
    assert client.post('/api/local-data/records/record-1/attempts', json=body(record())).status_code == 404
    assert client.get('/api/local-data/records/summary').json() == {'recordCount':0,'attemptCount':0}
    # 接受的简化边界：明确的新建请求仍可创建，不保留删除代数/墓碑
    create(client)
    assert client.delete('/api/local-data/records').status_code == 200
    assert client.get('/api/local-data/records/summary').json()['attemptCount'] == 0


def test_attempt_id_cannot_move_between_archives(client):
    create(client)
    other = record()
    other['id'] = 'other'
    other['exerciseId'] = 'other'
    assert client.post('/api/local-data/records', json=other).status_code == 422
    assert client.get('/api/local-data/records/summary').json()['recordCount'] == 1


def test_list_filters_statistics_and_attempt_pagination(client):
    item = record()
    item['attempts'] = [{**item['attempts'][0], 'id': f'answer-{i:02}', 'startedAt': f'2026-10-{i+1:02}T00:00:00Z'} for i in range(12)]
    create(client, item)
    result = client.get('/api/local-data/records', params={'after':'2026-10-10T00:00:00Z','before':'2026-10-12T23:00:00Z','zone':'Asia/Shanghai'}).json()
    assert result['overview']['count'] == 3
    assert result['overview']['days'] == 3
    assert result['records'][0]['attemptCount'] == 12
    assert 'attempts' not in result['records'][0]
    assert detail(client)['total'] == 12
    assert len(detail(client)['attempts']) == 10
    second = client.get('/api/local-data/records/record-1?page=2').json()
    assert [a['id'] for a in second['attempts']] == ['answer-00','answer-01']
    assert client.get('/api/local-data/records?mode=tapping').json()['total'] == 0
    for i in range(11):
        other = record()
        other.update(id=f'other-{i}',exerciseId=f'other-{i}')
        other['attempts'][0]['id'] = f'other-answer-{i}'
        create(client, other)
    result = client.get('/api/local-data/records?page=999&before=2027-01-01T00:00:00Z').json()
    assert result['total'] == 12
    assert result['page'] == 2 and len(result['records']) == 2


@pytest.mark.parametrize("zone", ["invalid", ""])
def test_invalid_time_zone_returns_specific_error(client, zone):
    response = client.get("/api/local-data/records", params={"zone": zone})
    assert response.status_code == 422
    assert response.json() == {"detail": "时区无效"}


def test_history_lookup_and_progress(client):
    create(client)
    target = {k: record()[k] for k in ('source','exerciseId','exercise','mode')}
    result = client.post('/api/local-data/records/lookup', json=target).json()
    assert result['record']['id'] == 'record-1'
    assert result['total'] == 1
    assert client.post('/api/local-data/records/lookup', json={**target,'exerciseId':'missing'}).json() is None
    result = client.post('/api/local-data/records/progress', json={'targets':[target]}).json()
    assert result[0]['attemptCount'] == 1 and 'attempts' not in result[0]


def test_read_only_uses_fields_for_the_saved_mode(client):
    item = tapping_record()
    create(client, item)
    hearing = record()
    hearing["id"] = "dictation"
    create(client, hearing)
    # 旧写入允许另一种模式的列和任意 JSON 字段。读时忽略，不能悄悄修改原档案。
    engine = client.app.state.resources.engine
    with engine.begin() as db:
        db.execute(text("UPDATE practice_attempts SET passed = 1 WHERE id = 'answer-1'"))
        db.execute(text("""
            UPDATE practice_attempts SET started_at = '2020-01-01T00:00:00Z', viewed_answer = 1,
                details = json_set(details, '$.debug', 'private', '$.details.timingEvents[0].extra', 123)
            WHERE id = 'tap'
        """))
    page = detail(client)
    assert page["attempts"] == item["attempts"]
    assert page["record"]["viewedAnswerCount"] == 0
    target = {key: item[key] for key in ("source", "exerciseId", "mode", "exercise")}
    lookup = client.post("/api/local-data/records/lookup", json=target).json()
    assert lookup["attempts"] == item["attempts"]
    assert lookup["record"] == page["record"]
    result = client.get("/api/local-data/records", params={
        "after": "2026-09-30T00:00:00Z", "before": "2026-10-02T00:00:00Z",
    }).json()
    assert result["overview"]["tappingCount"] == 1
    assert result["overview"]["passedCount"] == 0
    assert all(r["passedCount"] == 0 for r in result["records"])
    with engine.connect() as db:
        assert db.scalar(text("SELECT json_extract(details, '$.debug') FROM practice_attempts WHERE id = 'tap'")) == "private"


def test_history_keeps_omitted_dots_and_unfinished_answers(client):
    item = record()
    item["attempts"][0]["answerMeasures"] = [[{"kind": "note", "noteValue": "quarter"}]]
    create(client, item)
    page = detail(client)
    assert page["record"]["exercise"] == item["exercise"]
    assert page["attempts"] == item["attempts"]
    target = {key: item[key] for key in ("source", "exerciseId", "mode", "exercise")}
    assert client.post("/api/local-data/records/progress", json={"targets": [target]}).json() == [page["record"]]


def test_record_queries_publish_response_schemas(client):
    paths = client.get("/openapi.json").json()["paths"]
    def response_schema(path, method="get"):
        return paths["/api/local-data/records" + path][method]["responses"]["200"]["content"]["application/json"]["schema"]

    page = response_schema("/{record_id}")
    assert page.get("$ref") and page in response_schema("/lookup", "post")["anyOf"]
    assert response_schema("/progress", "post")["type"] == "array"
    assert response_schema("") and response_schema("/summary")


@pytest.mark.parametrize('change',[
    lambda r:r['attempts'][0].update(measures=[None]),
    lambda r:r['attempts'][0].update(answerMeasures=[[{'kind':'note','noteValue':'bad'}]]),
    lambda r:r['attempts'][0].update(playbackSettings=[None]),
    lambda r:r['attempts'][0].update(completedAt='2026-10-02T00:00:00Z'),
])
def test_invalid_attempt_never_overwrites(client,change):
    create(client)
    item=record()
    change(item)
    assert client.put('/api/local-data/records/record-1/attempts/answer-1',json=body(item)).status_code == 422
    assert detail(client)['attempts']==record()['attempts']


def tapping_record():
    item = record()
    item.update(mode="tapping", attempts=[{
        "id": "tap", "completedAt": item["updatedAt"], "bpm": 60, "metronomeEnabled": True,
        "timingWindows": {"perfectMs": 50, "hitMs": 150}, "passed": False,
        "targetCount": 1, "hitCount": 0, "missCount": 1, "wrongTapCount": 0,
        "details": {"stopped": False, "timingEvents": [{"kind": "miss", "targetIndex": 0, "eventIndex": 0}]},
    }])
    return item


@pytest.mark.parametrize("factory, fields", [
    (record, {"passed": True}),
    (record, {"id": "   "}),
    (record, {"debugInfo": "private-input"}),
    (record, {"startedAt": "2026-10-01T00:00:00"}),
    (record, {"viewedAnswer": 1}),
    (tapping_record, {"startedAt": "2020-01-01T00:00:00Z"}),
    (tapping_record, {"viewedAnswer": False}),
    (tapping_record, {"bpm": "60"}),
    (tapping_record, {"hitCount": False}),
    (tapping_record, {"details": None}),
    (tapping_record, {"timingWindows": {"perfectMs": 50, "hitMs": 100, "debugInfo": "private-input"}}),
])
def test_rejects_invalid_attempt_fields_on_both_write_paths(client, factory, fields):
    item = factory()
    item["attempts"][0].update(fields)
    response = client.post("/api/local-data/records", json=item)
    assert response.status_code == 422
    assert "private-input" not in response.text
    assert client.get("/api/local-data/records/summary").json()["recordCount"] == 0
    create(client, factory())
    assert client.post("/api/local-data/records/record-1/attempts", json=body(item)).status_code == 422
    assert detail(client)["attempts"] == factory()["attempts"]


def test_attempt_mode_and_score_must_match_saved_archive(client):
    create(client)
    url = "/api/local-data/records/record-1/attempts"
    assert client.post(url, json=body(tapping_record())).status_code == 422
    item = record()
    item["attempts"][0]["measures"] *= 2
    assert client.put(url + "/answer-1", json=body(item)).status_code == 422
    assert detail(client)["attempts"] == record()["attempts"]


def test_dictation_preserves_start_and_answer_exposure_and_freezes_on_completion(client):
    item = record()
    create(client, item)
    url = "/api/local-data/records/record-1/attempts/answer-1"
    attempt = item["attempts"][0]
    attempt["viewedAnswer"] = True
    assert client.put(url, json=body(item)).is_success
    assert client.put(url, json=body(record())).status_code == 422
    changed = {**attempt, "startedAt": "2024-01-01T00:00:00Z"}
    assert client.put(url, json={**body(item), "attempt": changed}).status_code == 422

    attempt["measures"][0].update(verificationCount=1, verdict="correct")
    attempt["completedAt"] = item["updatedAt"] = "2026-10-01T00:01:00Z"
    assert client.put(url, json=body(item)).is_success
    assert client.put(url, json=body(item)).is_success
    create(client, record())
    before = detail(client)
    assert before["record"]["completedCount"] == 1
    assert before["record"]["independentCount"] == 0
    stale = record()
    stale["attempts"][0]["viewedAnswer"] = True
    assert client.put(url, json=body(stale)).status_code == 422
    attempt["measures"][0]["questionPlayCount"] += 1
    assert client.put(url, json=body(item)).status_code == 422
    assert detail(client) == before


def test_tapping_allows_late_correction_without_moving_the_attempt(client):
    item = tapping_record()
    create(client, item)
    url = "/api/local-data/records/record-1/attempts/tap"
    tap = item["attempts"][0]
    tap.update(passed=True, hitCount=1, missCount=0)
    tap["details"]["timingEvents"] = [{
        "kind": "hit", "targetIndex": 0, "eventIndex": 0, "grade": "early", "tapOffsetMs": -60, "errorMs": -60,
    }]
    assert client.put(url, json=body(item)).is_success
    assert detail(client)["attempts"] == [tap]
    changed = {**tap, "completedAt": "2026-10-02T00:00:00Z"}
    assert client.put(url, json={**body(item), "attempt": changed}).status_code == 422
    tap["details"]["timingEvents"][0]["grade"] = "late"
    assert client.put(url, json=body(item)).status_code == 422
    tap["details"]["timingEvents"][0]["grade"] = "early"
    tap["details"]["timingEvents"][0]["eventIndex"] = 1
    assert client.put(url, json=body(item)).status_code == 422
    assert detail(client)["record"]["passedCount"] == 1


def test_tapping_targets_expand_triplets_and_skip_rests(client):
    item = tapping_record()
    item["exercise"]["measures"][0]["elements"] = [
        {"kind": "rest", "noteValue": "half", "dots": 1},
        {"kind": "triplet", "notes": [{"kind": "note", "noteValue": "eighth"}] * 3},
    ]
    tap = item["attempts"][0]
    tap.update(targetCount=3, missCount=3, wrongTapCount=1)
    events = [{"kind": "wrongTap", "tapOffsetMs": 50}]
    events += [{"kind": "miss", "eventIndex": i + 1, "targetIndex": i} for i in range(3)]
    tap["details"]["timingEvents"] = events
    create(client, item)
    assert detail(client)["attempts"] == [tap]
    events[2] = events[1]
    assert client.put("/api/local-data/records/record-1/attempts/tap", json=body(item)).status_code == 422


def test_rejects_duplicate_attempts_in_initial_archive(client):
    item = record()
    item["attempts"] *= 2
    assert client.post("/api/local-data/records", json=item).status_code == 422
    assert client.get("/api/local-data/records/summary").json()["attemptCount"] == 0


def test_upgrade_backs_up_and_preserves_exercises_and_attempts(tmp_path, monkeypatch, migration_config):
    database=tmp_path/'old.db'
    monkeypatch.setenv('DATABASE_URL',f'sqlite:///{database}')
    command.upgrade(migration_config,'0008_simplify_record_storage')
    engine=create_database_engine()
    with engine.begin() as c:
        c.execute(text("UPDATE practice_record_store SET value=:value WHERE key='records'"),{'value':json.dumps({'version':3,'records':[record()]})})
        c.execute(text("INSERT INTO custom_exercises(id,name,mode,exercise) VALUES ('old','旧题','dictation',:value)"),{'value':json.dumps(exercise())})
    initialize_database(engine)
    assert database.with_name(database.name+'.before-0008_simplify_record_storage.bak').exists()
    with TestClient(create_app(),headers=ORIGIN) as client:
        assert detail(client)['attempts'] == record()['attempts']
        assert client.get('/api/custom-exercises/old').json()['exercise'] == exercise()
        assert client.delete('/api/local-data/exercises').status_code == 200
        assert detail(client)['attempts'] == record()['attempts']
    with engine.connect() as c:
        assert c.execute(text('PRAGMA foreign_key_check')).fetchall()==[]
    engine.dispose()


def test_duplicate_attempt_ids_abort_migration_without_losing_document(tmp_path,monkeypatch,migration_config):
    database=tmp_path/'bad.db'
    monkeypatch.setenv('DATABASE_URL',f'sqlite:///{database}')
    command.upgrade(migration_config,'0008_simplify_record_storage')
    engine=create_database_engine()
    records=[record(),{**record(),'id':'other','exerciseId':'other'}]
    with engine.begin() as c:
        c.execute(text("UPDATE practice_record_store SET value=:value WHERE key='records'"),{'value':json.dumps({'version':3,'records':records})})
    with pytest.raises(IntegrityError):
        initialize_database(engine)
    with engine.connect() as c:
        assert c.execute(text('SELECT version_num FROM alembic_version')).scalar()=='0008_simplify_record_storage'
        assert json.loads(c.execute(text('SELECT value FROM practice_record_store')).scalar())['records']==records
    engine.dispose()


def test_overview_counts_attempts_local_days_and_independent_completion(client):
    tap = {**record(), 'id':'tap','exerciseId':'tap','mode':'tapping','attempts':[
        {'id':f'tap-{i}','completedAt':day,'bpm':60,'timingWindows':{'perfectMs':50,'hitMs':150},
         'targetCount':1,'hitCount':int(passed),'missCount':int(not passed),'wrongTapCount':0,'passed':passed}
        for i,(day,passed) in enumerate([('2026-09-01T00:00:00Z',False),('2026-09-22T00:00:00Z',True),('2026-09-22T01:00:00Z',False)])]}
    create(client,tap)
    item=record()
    item['attempts']=[]
    for i,(start,done,viewed) in enumerate([('2026-09-21T00:00:00Z',True,False),('2026-09-22T00:00:00Z',True,True),('2026-09-22T01:00:00Z',False,False)]):
        item['attempts'].append({**record()['attempts'][0], 'id':f'dictation-{i}','startedAt':start,
            'completedAt':'2026-09-22T02:00:00Z' if done else None,'viewedAnswer':viewed,
            'measures':[{'questionPlayCount':1,'verificationCount':int(done),'verdict':'correct' if done else 'unchecked'}]})
    create(client,item)
    result=client.get('/api/local-data/records',params={'after':'2026-09-16T00:00:00+08:00','before':'2026-09-22T12:00:00+08:00','zone':'Asia/Shanghai'}).json()
    assert result['overview']=={'count':5,'days':2,'tappingCount':2,'passedCount':1,'passRate':50,'dictationCount':3,'completedCount':2,'independentCount':1}
    assert detail(client,'tap')['total']==3
    client.delete('/api/local-data/records/tap')
    assert client.get('/api/local-data/records?mode=tapping').json()['overview']['passRate'] is None


def test_time_window_inclusive_local_boundary_excludes_future_and_uses_dictation_start(client):
    item=record()
    item['attempts']=[]
    for i,start in enumerate(['2026-09-15T15:59:59Z','2026-09-15T16:00:00Z','2026-09-22T03:00:00Z','2026-09-22T05:00:00Z']):
        item['attempts'].append({**record()['attempts'][0], 'id':f'window-{i}','startedAt':start})
    create(client,item)
    result=client.get('/api/local-data/records',params={'after':'2026-09-16T00:00:00+08:00','before':'2026-09-22T12:00:00+08:00','zone':'Asia/Shanghai'}).json()
    assert result['overview']['count']==2
    assert result['overview']['days']==2
    assert result['records'][0]['attemptCount']==4


def test_activity_uses_local_dates_and_ignores_pagination(client):
    for index, start in enumerate(['2026-10-01T15:59:59Z', '2026-10-01T16:00:00Z', '2026-10-01T16:01:00Z']):
        item = record()
        item.update(id=f'activity-{index}', exerciseId=f'activity-{index}')
        item['attempts'][0].update(id=f'activity-attempt-{index}', startedAt=start)
        create(client, item)
    params = {'after': '2026-10-01T00:00:00+08:00', 'before': '2026-10-03T23:00:00+08:00', 'zone': 'Asia/Shanghai', 'page_size': 1}
    expected = {'unit': 'day', 'points': [{'date': '2026-10-01', 'count': 1}, {'date': '2026-10-02', 'count': 2}, {'date': '2026-10-03', 'count': 0}]}
    for page in [1, 2, 3]:
        result = client.get('/api/local-data/records', params={**params, 'page': page}).json()
        assert len(result['records']) == 1
        assert result['activity'] == expected
        assert sum(point['count'] for point in result['activity']['points']) == result['overview']['count']
    empty = client.get('/api/local-data/records', params={**params, 'mode': 'tapping'}).json()
    assert all(point['count'] == 0 for point in empty['activity']['points'])
    assert len(empty['activity']['points']) == 3


def test_activity_months_fill_gaps_and_local_days_handle_dst(client):
    item = record()
    item['attempts'] = [{**record()['attempts'][0], 'id': f'dst-{i}', 'startedAt': start}
        for i, start in enumerate(['2026-03-08T06:59:59Z', '2026-03-08T07:00:00Z', '2026-05-01T12:00:00Z'])]
    create(client, item)
    result = client.get('/api/local-data/records', params={'after': '2026-03-07T00:00:00-05:00', 'before': '2026-03-09T23:00:00-04:00', 'zone': 'America/New_York'}).json()
    assert result['activity']['points'] == [{'date': '2026-03-07', 'count': 0}, {'date': '2026-03-08', 'count': 2}, {'date': '2026-03-09', 'count': 0}]
    result = client.get('/api/local-data/records', params={'before': '2026-06-30T23:00:00Z', 'zone': 'UTC'}).json()
    assert result['activity'] == {'unit': 'month', 'points': [{'date': '2026-03-01', 'count': 2}, {'date': '2026-04-01', 'count': 0}, {'date': '2026-05-01', 'count': 1}, {'date': '2026-06-01', 'count': 0}]}
