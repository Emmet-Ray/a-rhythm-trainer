"""通过实际 SDK Adapter 和临时 SQLite 测试，不访问上游。"""

import os
from contextlib import aclosing, closing
from pathlib import Path
from uuid import uuid4

from api.assistant_ui import ChatRequest, session_snapshot, stream_response
from assistant.models import ModelSelection, TurnModel
from assistant.sessions import SessionStore

SELECTION = ModelSelection(provider="deepseek", model="test-model")


def arguments():
    return {
        "title": "稳定四拍",
        "description": "全音符练习",
        "exercise": {
            "timeSignature": {"beats": 4, "beatType": 4},
            "measures": [{"elements": [{"kind": "note", "noteValue": "whole"}]}],
        },
    }


def submit(
    sid,
    uid="u1",
    text="问题",
    *,
    head=None,
    context=None,
    images=(),
    selection=SELECTION,
):
    parts = [{"type": "text", "text": text}] if text else []
    parts.extend(
        {
            "type": "file",
            "mediaType": i.media_type,
            "url": f"data:{i.media_type};base64,{i.data}",
        }
        for i in images
    )
    return dict(
        id=sid,
        trigger="submit-message",
        **({"modelSelection": selection.model_dump()} if head is None else {}),
        pydanticAiEntryId=head,
        messages=[
            dict(id=uid, role="user", parts=parts, metadata={"page_context": context})
        ],
    )


def post(client, path, uid="u1", text="问题", **options):
    result = client.get(path)
    head = None if result.status_code == 404 else result.json()["head_id"]
    return client.post(
        path + "/messages",
        json=submit(path.rsplit("/", 1)[-1], uid, text, head=head, **options),
    )


def temporary_store():
    return SessionStore(Path(os.environ["AI_SESSIONS_DIR"]) / uuid4().hex)


# 供应商协议测试需直接传入携带模拟网络传输的模型。
async def consume(store, sid, model, uid="u1", text="问题", *, selection=SELECTION):
    record = await store.sdk.read_record(sid)
    body = ChatRequest.model_validate(
        submit(sid, uid, text, head=record.head_id if record else None)
    )
    res = stream_response(store, record, body, TurnModel(selection, model, None))
    async with aclosing(res.body_iterator) as stream:
        return "".join([chunk async for chunk in stream])


async def single_turn(model, selection=SELECTION):
    with closing(temporary_store()) as store:
        stream = await consume(store, "test", model, text="出题", selection=selection)
        record = await store.sdk.read_record("test")
        return (
            await session_snapshot(store, record) if record else {"messages": []}
        ), stream
