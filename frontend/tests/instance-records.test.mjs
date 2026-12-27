import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { createServer } from 'vite';
const server = await createServer({configFile:false,server:{middlewareMode:true,watch:null,ws:false},optimizeDeps:{noDiscovery:true,include:[]}});
after(()=>server.close());
const { queryClient } = await server.ssrLoadModule('/src/query/queryClient.ts');
const api=await server.ssrLoadModule('/src/practice-records/practiceRecordStorage.ts');
const {recordDictationEvent}=await server.ssrLoadModule('/src/practice-records/practiceRecords.ts');
const exercise={timeSignature:{beats:4,beatType:4},measures:[{elements:[{kind:'note',noteValue:'whole'}]}]};
const context={source:'custom',exerciseId:'one',title:'测试题'};
const play=(record=null,id='attempt-1')=>recordDictationEvent(record,context,exercise,id,{type:'play',scope:'all'},'2026-10-07T00:00:01Z');

function observeWrites(t, respond = () => Response.json({ id: 'archive' })) {
  const calls = [];
  t.mock.method(globalThis, 'fetch', async (url, { method, body }) => {
    calls.push({ url, method, payload: JSON.parse(body) });
    return respond(calls.length);
  });
  return calls;
}

test('首次创建后只提交变更的尝试，使用服务端归并后的档案 ID', async t => {
  const calls = observeWrites(t);
  const writer = api.createPracticeRecordWriter();
  const first = play();
  await writer.save(first);
  await writer.save(first);
  await writer.save(play(first));
  assert.deepEqual(calls.map(c => [c.method, c.url]), [
    ['POST', '/api/local-data/records'],
    ['PUT', '/api/local-data/records/archive/attempts/attempt-1'],
  ]);
  assert.equal(calls[1].payload.attempt.measures[0].questionPlayCount, 2);
});

test('更新响应丢失，重试使用相同的 ID 和累计内容', async t => {
  const calls = observeWrites(t, n => {
    if (n === 2) throw Error('lost response');
    return Response.json({ id: 'archive' });
  });
  const writer = api.createPracticeRecordWriter();
  await writer.save(play());
  await writer.save(play(writer.current));
  assert.match(writer.getError(), /lost response/);
  await writer.retry();
  assert.equal(writer.getError(), '');
  assert.deepEqual(calls[2], calls[1]);
});

test('档案删除后旧访问不能重建，新访问仍能创建', async t => {
  const calls = observeWrites(t, n => n === 2 ? new Response(null, { status: 404 }) : Response.json({ id: 'archive' }));
  const writer = api.createPracticeRecordWriter();
  await writer.save(play());
  await writer.save(play(writer.current));
  assert.match(writer.getError(), /已被删除/);
  assert.equal(calls.length, 2);
  await api.createPracticeRecordWriter().save(play(null, 'new'));
  assert.equal(calls[2].url, '/api/local-data/records');
});

test('同一批只重试尚未确认的尝试，已提交的尝试不重复追加', async t => {
  const calls = observeWrites(t, n => n === 3 ? new Response(null, { status: 503 }) : Response.json({ id: 'archive' }));
  const writer = api.createPracticeRecordWriter();
  await writer.save(play());
  const second = play(writer.current, 'second');
  await writer.save(play(second, 'third'));
  assert.ok(writer.getError());
  await writer.retry();
  assert.equal(writer.getError(), '');
  assert.deepEqual(calls.slice(1).map(c => c.payload.attempt.id), ['second', 'third', 'third']);
  assert.ok(calls.slice(1).every(c => c.method === 'POST' && c.url.endsWith('/archive/attempts')));
});

test('跨题目复用写入器被拒绝', async t => {
  const calls = observeWrites(t);
  const writer = api.createPracticeRecordWriter();
  await writer.save(play());
  assert.throws(() => writer.save({ ...writer.current, exerciseId: 'other' }), /切换题目/);
  assert.equal(calls.length, 1);
});

test('列表查询包含服务端分页与时间筛选，不要求加载全量记录',async t=>{
  const now=new Date('2026-10-07T10:00:00Z');
  const fetch = t.mock.method(globalThis, 'fetch', async () => Response.json({ records: [] }));
  await queryClient.fetchQuery(api.recordListOptions('dictation','week',2,now));
  const params = new URL(fetch.mock.calls[0].arguments[0], 'http://localhost').searchParams;
  assert.equal(params.get('mode'),'dictation');assert.equal(params.get('page'),'2');
  assert.equal(params.get('before'),now.toISOString());assert.ok(params.get('after'));assert.ok(params.get('zone'));
});


test('同题历史能区分空记录和读取失败，清空记录后移除缓存', async t => {
  const target = { source: context.source, exerciseId: context.exerciseId, exercise, mode: 'dictation' };
  let fail = false;
  t.mock.method(globalThis, 'fetch', async () => {
    if (fail) throw Error('offline');
    return Response.json([null]);
  });
  const options = api.practiceProgressOptions([target]);
  assert.deepEqual(await queryClient.fetchQuery(options), [null]);
  fail = true;
  await assert.rejects(queryClient.fetchQuery(options), /offline/);
  fail = false;
  await api.clearPracticeRecords();
  assert.equal(queryClient.getQueryState(options.queryKey), undefined);
});

test('记录摘要共享在途读取，取消查询会传递到 HTTP 请求', async t => {
  queryClient.clear(); t.after(() => queryClient.clear());
  let requests = 0, requestSignal;
  t.mock.method(globalThis, 'fetch', (_url, { signal }) => {
    requests++; requestSignal = signal;
    return new Promise((_resolve, reject) => signal.addEventListener('abort', () => reject(signal.reason), { once: true }));
  });
  const first = queryClient.fetchQuery(api.recordTotalsOptions());
  const second = queryClient.fetchQuery(api.recordTotalsOptions());
  const outcomes = Promise.allSettled([first, second]);
  assert.equal(requests, 1);
  await queryClient.cancelQueries({ queryKey: ['records'] });
  assert.equal(requestSignal.aborted, true);
  assert.ok((await outcomes).every(result => result.status === 'rejected'));
  assert.equal(queryClient.getQueryData(api.recordTotalsOptions().queryKey), undefined);
});

test('保存使活跃记录摘要刷新，慢读取不阻塞后续事实保存', { timeout: 2000 }, async t => {
  const { QueryObserver } = await import('@tanstack/react-query');
  queryClient.clear();
  let reads = 0, writes = 0;
  const releases = [];
  t.mock.method(globalThis, 'fetch', async (url) => {
    if (url.endsWith('/summary')) {
      if (++reads === 1) return Response.json({ recordCount: 1, attemptCount: 1 });
      return new Promise(resolve => releases.push(() => resolve(Response.json({ recordCount: 1, attemptCount: 2 }))));
    }
    writes++; return Response.json({ id: 'archive-1' });
  });
  const observer = new QueryObserver(queryClient, api.recordTotalsOptions());
  const unsubscribe = observer.subscribe(() => {});
  t.after(() => { unsubscribe(); queryClient.clear(); });
  await queryClient.fetchQuery(api.recordTotalsOptions());
  const { save } = api.createPracticeRecordWriter();
  const first = play(); await save(first); await save(play(first));
  assert.equal(writes, 2);
  assert.ok(reads >= 2);
  for (const release of releases) release();
  await queryClient.fetchQuery(api.recordTotalsOptions());
  assert.equal(queryClient.getQueryData(api.recordTotalsOptions().queryKey).attemptCount, 2);
});

test('进度查询分批读取，保留空位，拒绝缺失条目和不同谱面的成绩', async t => {
  const targets = Array.from({ length: 51 }, (_, i) => ({
    source: 'preset', exerciseId: String(i), mode: 'tapping', exercise,
  }));
  let response = [{ ...targets[50], attemptCount: 2, passedCount: 1 }];
  t.mock.method(globalThis, 'fetch', async (_, { body }) => {
    const batch = JSON.parse(body).targets;
    assert.ok(batch.length <= 50);
    return Response.json(batch[0].exerciseId === '50' ? response : batch.map(() => null));
  });
  const read = () => queryClient.fetchQuery(api.practiceProgressOptions(targets));
  assert.deepEqual(await read(), [...Array(50).fill(null), ...response]);
  response = [];
  await assert.rejects(read, /不匹配/);
  response = [{ ...targets[50], exercise: { ...exercise, measures: [...exercise.measures, ...exercise.measures] } }];
  await assert.rejects(read, /不匹配/);
});

test('在途写入只跟进最新累计值，创建响应丢失必须先按原值重试', async t => {
  const writer = api.createPracticeRecordWriter();
  const pending = Promise.withResolvers();
  const calls = observeWrites(t, n => n === 1 ? pending.promise : Response.json({ id: 'archive' }));
  const first = play();
  const saving = writer.save(first);
  const second = play(first);
  writer.save(second);
  writer.save(play(second));
  assert.equal(calls.length, 1);
  pending.reject(Error('响应丢失'));
  await saving;
  assert.match(writer.getError(), /响应丢失/);
  assert.equal(calls.length, 1);
  await Promise.all([writer.retry(), writer.retry()]);
  assert.deepEqual(calls.map(c => c.method), ['POST', 'POST', 'PUT']);
  assert.deepEqual(calls[0], calls[1]);
  assert.equal(calls[2].payload.attempt.measures[0].questionPlayCount, 3);
  assert.equal(writer.getError(), '');
});

test('详情只读取指定页，拒绝其他档案的响应', async t => {
  const options = api.recordAttemptsOptions('one', 2);
  t.mock.method(globalThis, 'fetch', async url => {
    assert.equal(url, '/api/local-data/records/one?page=2');
    return Response.json({ record: { id: 'other' }, attempts: [] });
  });
  await assert.rejects(queryClient.fetchQuery(options), /不匹配/);
});

test('保存期间迟到的空进度不能覆盖新成绩，继续听题不重复查进度', async t => {
  const { QueryObserver } = await import('@tanstack/react-query');
  queryClient.clear();
  const target = { source: context.source, exerciseId: context.exerciseId, exercise, mode: 'dictation' };
  const options = api.practiceProgressOptions([target]);
  const initial = Promise.withResolvers();
  const summary = { ...target, id: 'archive', attemptCount: 1 };
  let reads = 0;
  t.mock.method(globalThis, 'fetch', async url => {
    if (url.endsWith('/progress')) return ++reads === 1 ? initial.promise : Response.json([summary]);
    return Response.json({ id: 'archive' });
  });
  const observer = new QueryObserver(queryClient, options);
  const unsubscribe = observer.subscribe(() => {});
  t.after(() => { unsubscribe(); queryClient.clear(); });
  const writer = api.createPracticeRecordWriter();
  const first = play();
  await writer.save(first);
  assert.equal(reads, 2);
  initial.resolve(Response.json([null]));
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(queryClient.getQueryData(options.queryKey), [summary]);
  await writer.save(play(first));
  assert.equal(reads, 2);
});
