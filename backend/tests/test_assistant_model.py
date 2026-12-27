"""用真实 SDK 和模拟上游验证 Responses 与 Chat Completions，不访问供应商。"""
import asyncio
import json

import httpx2 as httpx
import pytest

from assistant.models.providers.deepseek import create_model
from assistant_fakes import consume as run_turn, single_turn


def wire(event):
    return f'data: {json.dumps(event)}\n\n'.encode()


def response_events(output, *, response_id='r1'):
    base = {'id':response_id,'object':'response','created_at':1,'status':'in_progress',
            'model':'test-model','output':[],'parallel_tool_calls':False}
    yield {'type':'response.created','response':base}
    for i,item in enumerate(output):
        yield {'type':'response.output_item.added','output_index':i,'item':item}
        if item['type']=='reasoning':
            yield {'type':'response.reasoning_text.delta','item_id':item['id'],'output_index':i,'content_index':0,
                   'delta':item['content'][0]['text']}
        if item['type']=='message':
            text=item['content'][0]['text']
            yield {'type':'response.content_part.added','item_id':item['id'],'output_index':i,'content_index':0,
                   'part':{'type':'output_text','text':'','annotations':[]}}
            yield {'type':'response.output_text.delta','item_id':item['id'],'output_index':i,'content_index':0,'delta':text}
            yield {'type':'response.output_text.done','item_id':item['id'],'output_index':i,'content_index':0,'text':text}
        yield {'type':'response.output_item.done','output_index':i,'item':item}
    yield {'type':'response.completed','response':{**base,'status':'completed','output':output}}


def event_stream(events):
    chunks = (wire({**event, "sequence_number": i}) for i, event in enumerate(events))
    return httpx.Response(200, headers={"content-type": "text/event-stream"}, content=b"".join(chunks))


def upstream(output, response_id='r1'):
    return event_stream(response_events(output, response_id=response_id))


def mock_upstream(monkeypatch, handler):
    # 只替换网络传输，客户端和请求策略仍由真实 Provider 创建。
    monkeypatch.setattr(
        httpx.AsyncHTTPTransport, "handle_async_request", httpx.MockTransport(handler).handle_async_request
    )


async def consume(monkeypatch, handler, clients=None):
    mock_upstream(monkeypatch, handler)
    async with create_model('test-model', 'secret-test') as model:
        if clients is not None:
            clients.append(model.client)
        return await single_turn(model)


def test_responses_tool_round_trip(monkeypatch):
    requests=[]
    args={'title':'练习','description':'四拍','exercise':{'timeSignature':{'beats':4,'beatType':4},
          'measures':[{'elements':[{'kind':'note','noteValue':'whole'}]}]}}
    reasoning={'id':'rs_1','type':'reasoning','summary':[], 'content':[{'type':'reasoning_text','text':'规划节奏'}]}
    call={'id':'fc_1','type':'function_call','call_id':'call_1','name':'propose_rhythm_exercise',
          'arguments':json.dumps(args),'status':'completed'}
    answer={'id':'msg_1','type':'message','status':'completed','role':'assistant',
            'content':[{'type':'output_text','text':'慢速练习','annotations':[]}]}
    def handler(request):
        assert request.url.host=='api.deepseek.com' and request.url.path=='/responses'
        body=json.loads(request.content); requests.append(body)
        assert body['model']=='test-model' and body['stream'] is True
        assert body['store'] is False
        assert 'max_output_tokens' not in body
        assert body['tools'][0]['name']=='propose_rhythm_exercise'
        assert body['tools'][0]['strict'] is False
        if len(requests)==1: return upstream([reasoning,call])
        returns=[p for p in body['input'] if p.get('type')=='function_call_output']
        assert returns[-1]['call_id']=='call_1'
        assert json.loads(returns[-1]['output'])['generated_exercise']['title']=='练习'
        assert any(p.get('type')=='reasoning' and p.get('id')=='rs_1'
                   and p.get('content')==reasoning['content'] for p in body['input'])
        return upstream([answer],'r2')
    session, stream = asyncio.run(consume(monkeypatch, handler))
    assert session["head_id"]
    assert len(requests)==2
    assert stream.index('tool-output-available')<stream.index('慢速练习')
    assert '规划节奏' not in stream  # 内部推理不提供给聊天界面。
    assert '规划节奏' not in json.dumps(session, ensure_ascii=False)


@pytest.mark.parametrize('code,message',[(401,'凭证无效'),(402,'额度不足'),(429,'请求受限'),(500,'模型服务请求失败')])
def test_upstream_errors_are_sanitized(monkeypatch,code,message):
    calls=[]
    def handler(request):
        calls.append(request)
        return httpx.Response(code, headers={"retry-after-ms": "1"}, json={'error':{'message':'secret-test'}})
    session, stream = asyncio.run(consume(monkeypatch, handler))
    assert not session["messages"]
    assert message in stream
    assert 'secret-test' not in stream
    if code in (401, 402):
        assert len(calls) == 1


@pytest.mark.parametrize("code", [429, 500])
def test_transient_error_before_stream_can_recover(monkeypatch, code):
    calls = []

    def handler(request):
        calls.append(request)
        if len(calls) == 1:
            return httpx.Response(code, headers={"retry-after-ms": "1"}, json={"error": {"message": "secret-test"}})
        return upstream([{"id": "msg", "type": "message", "status": "completed", "role": "assistant",
                          "content": [{"type": "output_text", "text": "恢复成功", "annotations": []}]}])

    session, stream = asyncio.run(consume(monkeypatch, handler))
    assert len(calls) == 2
    assert session["head_id"]
    assert stream.count("恢复成功") == 1
    assert "secret-test" not in stream


def test_missing_terminal_does_not_execute_partial_tool(monkeypatch):
    call={'id':'fc_1','type':'function_call','call_id':'call_1','name':'propose_rhythm_exercise','arguments':'','status':'in_progress'}
    events=list(response_events([call]))[:2]
    events.append({'type':'response.function_call_arguments.delta','item_id':'fc_1','output_index':0,'delta':'{"title":'})
    session, stream = asyncio.run(consume(monkeypatch, lambda _: event_stream(events)))
    assert 'tool-output-available' not in stream
    assert not session["messages"]


def test_missing_terminal_does_not_commit_complete_looking_text(monkeypatch):
    answer={'id':'m1','type':'message','status':'completed','role':'assistant',
            'content':[{'type':'output_text','text':'未确认完整的回答','annotations':[]}]}
    events=list(response_events([answer]))[:-1]
    session, stream = asyncio.run(consume(monkeypatch, lambda _: event_stream(events)))
    assert not session["messages"]
    assert '未确认完整的回答' not in json.dumps(session,ensure_ascii=False)


def test_unconfirmed_tool_call_is_not_executed_or_retried(monkeypatch):
    args={'title':'不应生成','description':'四拍','exercise':{'timeSignature':{'beats':4,'beatType':4},
          'measures':[{'elements':[{'kind':'note','noteValue':'whole'}]}]}}
    call={'id':'fc1','type':'function_call','call_id':'c1','name':'propose_rhythm_exercise',
          'arguments':json.dumps(args),'status':'completed'}
    events=list(response_events([call]))[:-1]
    calls=[]
    def handler(request):
        calls.append(request)
        return event_stream(events)
    session, stream = asyncio.run(consume(monkeypatch, handler))
    assert not session["messages"]
    assert len(calls)==1
    assert 'tool-output-available' not in stream


def test_cancelling_http_stream_closes_upstream(monkeypatch):
    async def scenario():
        waiting, closed = asyncio.Event(), asyncio.Event()
        class SlowStream(httpx.AsyncByteStream):
            async def __aiter__(self):
                yield wire({'type':'response.created','sequence_number':0,'response':{
                    'id':'r1','model':'test-model','status':'in_progress','output':[]}})
                waiting.set()
                await asyncio.Event().wait()
            async def aclose(self):
                closed.set()
        clients = []
        def handler(request):
            return httpx.Response(200, headers={'content-type':'text/event-stream'}, stream=SlowStream())
        task=asyncio.create_task(consume(monkeypatch, handler, clients))
        await asyncio.wait_for(waiting.wait(),2)
        task.cancel()
        with pytest.raises(asyncio.CancelledError): await task
        assert closed.is_set()
        assert clients[0].is_closed()
    asyncio.run(scenario())


@pytest.mark.parametrize('complete_arguments', [False, True])
def test_output_limit_does_not_execute_tool_or_retry(monkeypatch, complete_arguments):
    args = {'title': '不应生成', 'description': '四拍', 'exercise': {
        'timeSignature': {'beats': 4, 'beatType': 4},
        'measures': [{'elements': [{'kind': 'note', 'noteValue': 'whole'}]}]}}
    call = {'id': 'fc1', 'type': 'function_call', 'call_id': 'c1',
            'name': 'propose_rhythm_exercise', 'status': 'incomplete',
            'arguments': json.dumps(args) if complete_arguments else '{"title":'}
    events = list(response_events([call]))
    events[-1]['type'] = 'response.incomplete'
    events[-1]['response'].update(status='incomplete', incomplete_details={'reason': 'max_output_tokens'})
    calls = []
    def handler(request):
        calls.append(request)
        return event_stream(events)
    session, stream = asyncio.run(consume(monkeypatch, handler))
    assert not session["messages"]
    assert '本次输出达到模型上限' in stream
    assert 'tool-output-available' not in stream
    assert len(calls) == 1


def test_shared_sdk_provider_isolates_reasoning_across_services_and_restart(tmp_path, monkeypatch):
    from pydantic_ai.models.openai import OpenAIResponsesModel
    from pydantic_ai.providers.openai import OpenAIProvider
    from assistant.models import ModelSelection
    from assistant.models.requests import RESPONSES_SETTINGS
    from assistant.sessions import SessionStore

    requests = []

    def respond(request):
        requests.append(json.loads(request.content)["input"])
        answer = {"id": "msg", "type": "message", "status": "completed", "role": "assistant",
                  "content": [{"type": "output_text", "text": "visible", "annotations": []}]}
        reasoning = {"id": "rs", "type": "reasoning", "summary": [],
                     "content": [{"type": "reasoning_text", "text": request.url.host}]}
        return upstream([reasoning, answer], f"r{len(requests)}")

    mock_upstream(monkeypatch, respond)

    async def run():
        session_id = "test"
        for index, provider in enumerate(("chatgpt", "third", "chatgpt")):
            store = SessionStore(tmp_path)
            try:
                choice = ModelSelection(provider=provider, model="same-model")
                async with OpenAIProvider(api_key="test", base_url=f"https://{provider}.test/v1") as sdk_provider:
                    model = OpenAIResponsesModel(choice.model, provider=sdk_provider, settings=RESPONSES_SETTINGS)
                    stream = await run_turn(store, session_id, model, str(index), selection=choice)
                    assert "data-conversation-saved" in stream
            finally:
                store.close()

    asyncio.run(run())
    assert "visible" in json.dumps(requests[1]) and "chatgpt.test" not in json.dumps(requests[1])
    assert "chatgpt.test" in json.dumps(requests[2]) and "third.test" not in json.dumps(requests[2])


@pytest.mark.parametrize("finish_reason", [None, "network_error", "tool_calls"])
def test_zhipu_requires_confirmation_before_tool_execution(monkeypatch, finish_reason):
    from assistant.models import ModelSelection
    from assistant.models.providers import zhipu

    choice = ModelSelection(provider="zhipu", model="glm-5.4")

    args = {"title": "节奏", "description": "练习", "exercise": {
        "timeSignature": {"beats": 4, "beatType": 4},
        "measures": [{"elements": [{"kind": "note", "noteValue": "whole"}]}]}}
    calls = []

    def chunk(delta, reason=None):
        return wire({"id": "c", "object": "chat.completion.chunk", "created": 1, "model": choice.model,
                     "choices": [{"index": 0, "delta": delta, "finish_reason": reason}]})

    def respond(request):
        assert str(request.url) == "https://open.bigmodel.cn/api/paas/v4/chat/completions"
        assert request.headers["authorization"] == "Bearer test-only"
        body = json.loads(request.content)
        assert body["parallel_tool_calls"] is False
        assert body["stream"] and body["model"] == choice.model
        calls.append(body)
        if len(calls) == 1:
            data = chunk({"role": "assistant", "reasoning_content": "规划节奏"})
            data += chunk({"tool_calls": [{
                "index": 0, "type": "function", "id": "call",
                "function": {"name": "propose_rhythm_exercise", "arguments": json.dumps(args)},
            }]})
            if finish_reason:
                data += chunk({}, finish_reason) + b"data: [DONE]\n\n"
        else:
            data = chunk({"role": "assistant", "content": "完成"}) + chunk({}, "stop") + b"data: [DONE]\n\n"
        return httpx.Response(200, headers={"content-type": "text/event-stream"}, content=data)

    mock_upstream(monkeypatch, respond)

    async def run():
        async with zhipu.create_model(choice.model, "test-only") as model:
            session, stream = await single_turn(model, choice)
            if finish_reason == "tool_calls":
                assert "tool-output-available" in stream
                assert session["head_id"]
                assert len(calls) == 2
                messages = calls[1]["messages"]
                assert messages[-2]["reasoning_content"] == "规划节奏"
                assert messages[-1]["role"] == "tool" and messages[-1]["tool_call_id"] == "call"
            else:
                assert "tool-output-available" not in stream
                assert not session["messages"]
                assert len(calls) == 1

    asyncio.run(run())
