import assert from "node:assert/strict";
import { test } from "node:test";
import { createServer } from "vite";

const server = await createServer({ configFile: false,
  server: { middlewareMode: true, watch: null, ws: false }, optimizeDeps: { noDiscovery: true, include: [] } });
let AssistantConversation, AssistantContext, parseGeneratedExercise, connectionsOptions, queryClient;
try {
  ({ parseGeneratedExercise } = await server.ssrLoadModule("/src/exercises/GeneratedExercise.ts"));
  ({ queryClient } = await server.ssrLoadModule("/src/query/queryClient.ts"));
  ({ connectionsOptions } = await server.ssrLoadModule("/src/api/modelConnections.ts"));
  ({ AssistantConversation } = await server.ssrLoadModule("/src/assistant/conversation.ts"));
  ({ AssistantContext } = await server.ssrLoadModule("/src/assistant/assistantContext.ts"));
} finally { await server.close(); }
const stamp = "2026-10-03T02:00:00+00:00";
const snapshot = { page: "editor", description: "编辑页", state: { measure_count: 2 } };
const empty = () => ({ id: "session1", messages: [], head_id: null });
const final = () => ({ ...empty(), head_id: "head", messages: [
  { id: "u1", role: "user", parts: [{ type: "text", text: "问题" }], metadata: { created_at: stamp, page_context: snapshot } },
  { id: "a1", role: "assistant", parts: [{ type: "step-start" }, { type: "text", text: "完整回答", state: "done" }] },
] });
const events = [{ type: "start", messageId: "a1" }, { type: "start-step" },
  { type: "text-start", id: "t1" }, { type: "text-delta", id: "t1", delta: "完整回答" },
  { type: "text-end", id: "t1" }, { type: "finish-step" }, { type: "finish" }];
function sse(values = events) {
  const bytes = new TextEncoder().encode(values.map(e => `data: ${JSON.stringify(e)}\r\n\r\n`).join("") + "data: [DONE]\n\n");
  return new Response(new ReadableStream({ start(controller) {
    for (let i = 0; i < bytes.length; i++) controller.enqueue(bytes.slice(i, i + 1));
    controller.close();
  } }), { headers: { "Content-Type": "text/event-stream", "x-vercel-ai-ui-message-stream": "v1" } });
}

test("双击不重复提交，同步失败时阻止下一次发送", async t => {
  let release;
  const waiting = new Promise(resolve => { release = resolve; });
  const fetch = t.mock.method(globalThis, "fetch", async (url, options) => {
    await waiting;
    if (options.method === "POST") return sse();
    throw new TypeError("network");
  });
  const conversation = new AssistantConversation();
  const running = conversation.send("问题", snapshot);
  assert.equal(await conversation.send("重复", snapshot), "rejected");
  release(); await running;
  assert.equal(conversation.getSnapshot().needsSync, true);
  const before = fetch.mock.calls.length;
  assert.equal(await conversation.send("下一条", snapshot), "rejected");
  assert.equal(fetch.mock.calls.length, before);
});


test("新对话或身份重置后，旧请求不会恢复旧历史", async t => {
  let release;
  t.mock.method(globalThis, "fetch", async () => {
    await new Promise(resolve => { release = resolve; });
    return Response.json(empty());
  });
  const conversation = new AssistantConversation();
  const running = conversation.send("旧问题", snapshot);
  await new Promise(resolve=>setImmediate(resolve));
  conversation.reset(); release(); await running;
  assert.equal(conversation.getSnapshot().session, null);
  assert.equal(conversation.getSnapshot().busy, false);
});


test("页面快照深复制，旧页面卸载不清除新页面，离开页面清空", () => {
  const context = new AssistantContext(), old = Symbol(), current = Symbol();
  const page = structuredClone(snapshot);
  context.publish(old, page);
  page.state.measure_count = 9;
  assert.equal(context.readCurrentPageContext().state.measure_count, 2);
  const copy = context.readCurrentPageContext(); copy.state.measure_count = 10;
  assert.equal(context.readCurrentPageContext().state.measure_count, 2);
  context.publish(current, { page: "home", description: "首页", state: {} });
  context.remove(old);
  assert.equal(context.readCurrentPageContext().page, "home");
  context.remove(current);
  assert.equal(context.readCurrentPageContext(), null);
});


test("候选练习先校验节奏，返回独立数据", () => {
  const value = { id: "proposal", title: "四拍", description: "基础", exercise: {
    timeSignature: { beats: 4, beatType: 4 },
    measures: [{ elements: Array.from({ length: 4 }, () => ({ kind: "note", noteValue: "quarter" })) }],
  } };
  const proposal = parseGeneratedExercise(value);
  proposal.exercise.measures[0].elements[0].kind = "rest";
  assert.equal(value.exercise.measures[0].elements[0].kind, "note");
  assert.throws(() => parseGeneratedExercise({ ...value, id: "" }));
  assert.throws(() => parseGeneratedExercise({ ...value, exercise: { ...value.exercise, measures: [{ elements: [] }] } }));
});


test("应用能力随编辑目标注册与注销，旧编辑器不能注销新目标", () => {
  const scope = new AssistantContext();
  const first = Symbol(), second = Symbol();
  let applied;
  const apply = proposal => { applied = proposal; return true; };
  scope.registerApply(first, () => false);
  scope.registerApply(second, apply);
  scope.removeApply(first);
  assert.equal(scope.getApplySnapshot(), apply);
  assert.equal(scope.getApplySnapshot()({ id: "p" }), true);
  assert.deepEqual(applied, { id: "p" });
  assert.equal(scope.readCurrentPageContext(), null);
  scope.registerApply(second, null);
  assert.equal(scope.getApplySnapshot(), null);
  scope.registerApply(second, apply);
  scope.removeApply(second);
  assert.equal(scope.getApplySnapshot(), null);
});



test("覆盖面板的编辑目标优先，背景更新不抢占，关闭后恢复背景目标", () => {
  const scope = new AssistantContext();
  const background = Symbol(), overlay = Symbol();
  const first = () => true, updated = () => false, top = () => true;
  scope.registerApply(background, first);
  scope.registerApply(overlay, top);
  scope.registerApply(background, updated);
  assert.equal(scope.getApplySnapshot(), top);
  scope.registerApply(overlay, null);
  assert.equal(scope.getApplySnapshot(), null);
  scope.removeApply(overlay);
  assert.equal(scope.getApplySnapshot(), updated);
});

test("SDK 消费分片中文，仅提交新消息与快照，结束后核对服务端历史", async t => {
  let request;
  t.mock.method(globalThis, "fetch", async (url, options) => {
    if (options.method === "POST") { request = JSON.parse(options.body); return sse(); }
    const saved = final(); saved.id=request.id; saved.messages[0].id = request.messages[0].id;
    return Response.json(saved);
  });
  const c = new AssistantConversation();
  await c.send("问题", snapshot);
  assert.deepEqual(Object.keys(request).sort(), ["id", "messages", "pydanticAiEntryId", "trigger"]);
  assert.equal(request.id, c.chat.id);
  assert.equal(request.trigger, "submit-message");
  assert.equal(request.messages.length, 1);
  assert.deepEqual(request.messages[0].metadata.page_context, snapshot);
  assert.equal(request.messages[0].parts[0].text, "问题");
  assert.equal(c.chat.messages[1].parts[1].text, "完整回答");
  assert.equal(c.getSnapshot().busy, false);
  assert.equal("messages" in c.getSnapshot().session, false);
  assert.equal(c.getSnapshot().acceptedInput.id, request.messages[0].id);
  c.dispose();
});

test("SDK 工具结果在后续回复前可用，停止后移除未保存的整轮内容", async t => {
  let controller;
  const output = { generated_exercise: { id: "p1" } };
  t.mock.method(globalThis, "fetch", async (url, options) => {
    if (options.method === "POST") {
      return new Response(new ReadableStream({ start(c) {
        controller = c;
        options.signal.addEventListener("abort", () => c.error(options.signal.reason), { once: true });
      } }), { headers: { "Content-Type": "text/event-stream" } });
    }
    return new Response(null,{status:404});
  });
  const c = new AssistantConversation();
  const pending = c.send("问题", snapshot);
  const tick = () => new Promise(resolve => setTimeout(resolve, 5));
  await tick();
  const emit = event => controller.enqueue(new TextEncoder().encode(`data: ${JSON.stringify(event)}\n\n`));
  emit({ type: "start", messageId: "a1" }); emit({ type: "start-step" });
  emit({ type: "tool-input-start", toolCallId: "c1", toolName: "propose_rhythm_exercise" });
  emit({ type: "tool-input-available", toolCallId: "c1", toolName: "propose_rhythm_exercise", input: {} });
  emit({ type: "tool-output-available", toolCallId: "c1", output });
  await tick();
  assert.equal(c.getSnapshot().busy, true);
  assert.deepEqual(c.chat.messages[1].parts[1].output, output);
  c.stop(); assert.equal(await pending, "rejected");
  assert.deepEqual(c.chat.messages.map(message => message.id), []);
  assert.equal(c.getSnapshot().busy, false);
  assert.match(c.getSnapshot().notice, /已停止/);
  c.dispose();
});

test("SDK 错误与过期会话不自动重发，未确认同步时阻止继续发送", async t => {
  let posts = 0;
  t.mock.method(globalThis, "fetch", async (url, options) => {
    if (options.method === "POST") { posts++; return new Response("", { status: 404 }); }
    if (!posts) return Response.json(final());
    return new Response("", { status: 404 });
  });
  const c = new AssistantConversation();
  await c.open("session1");
  await c.send("问题", snapshot);
  assert.equal(c.getSnapshot().expired, true);
  assert.equal(posts, 1);
  assert.equal(await c.send("问题", snapshot), "rejected");
  c.dispose();
});

test("流中未收到错误事件时，仍按后端最终状态提示失败", async t => {
  t.mock.method(globalThis, "fetch", async (url, options) => {
    if (options.method === "POST") return sse(events.slice(0, -2));
    return new Response(null,{status:404});
  });
  const c = new AssistantConversation();
  await c.send("问题", snapshot);
  assert.match(c.getSnapshot().error, /未完成/);
  assert.equal(c.getSnapshot().needsSync, false);
  c.dispose();
});


test("刷新恢复服务端消息，恢复失败阻止发送且不遗忘会话", async t => {
  const values = new Map([["rhythm:assistant:v1:test", "session1"]]);
  const previous = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  Object.defineProperty(globalThis, "localStorage", { configurable: true, value: {
    getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, value), removeItem: key => values.delete(key),
  } });
  t.after(() => { if (previous) Object.defineProperty(globalThis, "localStorage", previous); else delete globalThis.localStorage; });
  let fail = true;
  t.mock.method(globalThis, "fetch", async () => { if (fail) throw new Error("offline"); return Response.json(final()); });
  const conversation = new AssistantConversation("test");
  await conversation.restore();
  assert.equal(conversation.getSnapshot().expired, true);
  assert.equal(await conversation.send("不能另开一轮", null), "rejected");
  assert.equal(values.get("rhythm:assistant:v1:test"), "session1");
  fail = false;
  await conversation.restore();
  assert.equal(conversation.getSnapshot().expired, false);
  assert.equal(conversation.chat.messages.at(-1).parts.at(-1).text, "完整回答");
  conversation.dispose();
  assert.equal(values.get("rhythm:assistant:v1:test"), "session1");
  const reopened = new AssistantConversation("test");
  await reopened.restore();
  reopened.reset();
  assert.equal(values.has("rhythm:assistant:v1:test"), false);
});

test("打开历史期间新建会话，迟到响应不能覆盖新会话", async t => {
  let release;
  t.mock.method(globalThis, "fetch", async () => { await new Promise(resolve => { release = resolve; }); return Response.json(final()); });
  const conversation = new AssistantConversation();
  const loading = conversation.open("session1");
  assert.equal(conversation.getSnapshot().restoring, true);
  conversation.reset(); release();
  assert.equal(await loading, false);
  assert.equal(conversation.getSnapshot().session, null);
  assert.deepEqual(conversation.chat.messages, []);
});

test("版本冲突后恢复新历史，不自动重发问题", async t => {
  let posts = 0;
  t.mock.method(globalThis, "fetch", async (url, options) => {
    if (options.method === "POST") {
      posts++;
      assert.equal(JSON.parse(options.body).pydanticAiEntryId, "head");
      return sse([{ type: "error", errorText: "会话已变化" }]);
    }
    return Response.json({ ...final(), head_id: posts ? "newer" : "head" });
  });
  const c = new AssistantConversation();
  await c.open("session1");
  assert.equal(await c.send("尚未保存", null), "rejected");
  assert.equal(posts, 1);
  assert.equal(c.getSnapshot().session.head_id, "newer");
  assert.equal(c.chat.messages.length, 2);
});

test("初始化在恢复结果确定前保持等待，没有历史时才进入新对话", async t => {
  const previous = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  let saved = "session1", release;
  Object.defineProperty(globalThis, "localStorage", { configurable: true, value: {
    getItem: () => saved, setItem: () => {}, removeItem: () => {},
  } });
  t.after(() => { if (previous) Object.defineProperty(globalThis, "localStorage", previous); else delete globalThis.localStorage; });
  t.mock.method(globalThis, "fetch", async () => { await new Promise(resolve => { release = resolve; }); return Response.json(final()); });
  const c = new AssistantConversation("test");
  assert.equal(c.getSnapshot().initialized, false);
  const pending = c.restore();
  assert.equal(c.getSnapshot().initialized, false);
  release(); await pending;
  assert.equal(c.getSnapshot().initialized, true);
  assert.equal(c.getSnapshot().session.id, "session1");
  saved = null;
  const fresh = new AssistantConversation("test");
  await fresh.restore();
  assert.equal(fresh.getSnapshot().initialized, true);
  assert.equal(fresh.getSnapshot().session, null);
});

for (const fail of [false, true]) test(`生成中切换历史：${fail ? "失败后保留原会话并要求同步" : "旧流结束不能覆盖目标"}`, async t => {
  let ready, oldSignal;
  const streaming = new Promise(resolve => { ready = resolve; });
  t.mock.method(globalThis, "fetch", async (url, options) => {
    if (options.method === "POST") {
      oldSignal = options.signal;
      return new Response(new ReadableStream({ start(controller) {
        options.signal.addEventListener("abort", () => controller.error(options.signal.reason), { once: true });
        ready();
      } }), { headers: { "Content-Type": "text/event-stream" } });
    }
    if (url.endsWith("session2")) {
      if (fail) throw new TypeError("offline");
      return Response.json({ ...final(), id: "session2" });
    }
    return Response.json(final());
  });
  const c = new AssistantConversation();
  await c.open("session1");
  const pending = c.send("原会话问题", snapshot);
  await streaming;
  assert.equal(c.getSnapshot().busy, true);
  assert.equal(await c.open("session2"), !fail);
  await pending;
  assert.equal(oldSignal.aborted, true);
  assert.equal(c.getSnapshot().session.id, fail ? "session1" : "session2");
  assert.equal(c.getSnapshot().needsSync, fail);
  assert.equal(c.getSnapshot().busy, false);
  if (fail) {
    assert.equal(await c.send("不能重复发送", null), "rejected");
    await c.sync();
    assert.equal(c.getSnapshot().needsSync, false);
  } else assert.equal(c.chat.messages.at(-1).parts.at(-1).text, "完整回答");
});


test("按对话保存模型，保存期间不发送消息，切换失败保留原选择", async t => {
  const deep = { provider: "deepseek", model: "deepseek-test" };
  const chat = { provider: "chatgpt", model: "gpt-test" };
  const originalWindow = globalThis.window;
  globalThis.window = new EventTarget();
  t.after(() => { if (originalWindow === undefined) delete globalThis.window; else globalThis.window = originalWindow; });
  let release;
  let fail = false;
  t.mock.method(globalThis, "fetch", async (url, options) => {
    if (options.method === "PUT") {
      await new Promise(resolve => { release = resolve; });
      return fail ? Response.json({ detail: "模型不可用" }, { status: 400 }) : Response.json({ model_selection: JSON.parse(options.body) });
    }
    return Response.json({ ...final(), model_selection: deep });
  });
  const conversation = new AssistantConversation();
  await conversation.open("session1");
  const selecting = conversation.selectModel(chat);
  assert.equal(await conversation.send("不应发送", null), "rejected");
  release();
  assert.equal(await selecting, true);
  assert.deepEqual(conversation.getSnapshot().session.model_selection, chat);
  fail = true;
  const rejected = conversation.selectModel(deep);
  release();
  assert.equal(await rejected, false);
  assert.deepEqual(conversation.getSnapshot().session.model_selection, chat);
  assert.equal(conversation.getSnapshot().error, "模型不可用");
});

test("新对话只在首次发送时提交选择，生成时拒绝切换模型", async t => {
  const choice = {provider:"deepseek",model:"test"};
  const requests=[];
  t.mock.method(globalThis,"fetch",async (url,options)=>{
    const body=JSON.parse(options.body);
    requests.push(body);
    return sse([...events.slice(0,-1),{type:"data-conversation-saved",transient:true,data:{conversation_id:body.id,entry_ids:["version"]}},events.at(-1)]);
  });
  const c=new AssistantConversation();
  assert.ok(await c.selectModel(choice));
  assert.equal(requests.length,0);
  const pending=c.send("第一轮",null);
  assert.equal(await c.selectModel({provider:"other",model:"other"}),false);
  assert.equal(await pending,"accepted");
  assert.equal(await c.send("第二轮",null),"accepted");
  assert.equal(requests.length,2);
  assert.deepEqual(requests[0].modelSelection,choice);
  assert.equal(requests[1].modelSelection,undefined);
  assert.equal(requests[1].pydanticAiEntryId,"version");
});

test("选模偏好由浏览器保存，打开旧会话不改变偏好", async t => {
  const previous = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  const values = new Map();
  Object.defineProperty(globalThis, "localStorage", { configurable: true, value: {
    getItem: key => values.get(key), setItem: (key, value) => values.set(key, value),
  } });
  t.after(() => { if (previous) Object.defineProperty(globalThis, "localStorage", previous); else delete globalThis.localStorage; });
  const choice = { provider: "deepseek", model: "new" };
  const other = { provider: "chatgpt", model: "old" };
  const fetch = t.mock.method(globalThis, "fetch", async (_, options) =>
    Response.json(options.method === "PUT" ? {model_selection: other} : {...final(), model_selection: other}));
  const c = new AssistantConversation();
  await c.selectModel(choice);
  assert.deepEqual(new AssistantConversation().getSnapshot().draftSelection, choice);
  await c.open("session1");
  assert.deepEqual(c.getSnapshot().session.model_selection, other);
  assert.deepEqual(new AssistantConversation().getSnapshot().draftSelection, choice);
  await c.selectModel(other);
  c.reset();
  assert.deepEqual(c.getSnapshot().draftSelection, other);
  assert.equal(fetch.mock.calls.length, 2);
});

test("助手与设置共用一次本地目录查询，不触发供应商刷新", async t => {
  t.after(() => queryClient.clear());
  const fetch = t.mock.method(globalThis, "fetch", async () => Response.json({
    deepseek: { name: "DeepSeek", auth: "api_key", configured: true, models: [{ id: "test", name: "Test" }] },
  }));
  const read = () => queryClient.fetchQuery(connectionsOptions);
  await Promise.all([read(), read()]);
  assert.equal((await read()).deepseek.models[0].id, "test");
  assert.deepEqual(fetch.mock.calls.map(({arguments: [url, options]}) => [url, options.method]),
    [["/api/model-connections", "GET"]]);
});

test("纯图片消息随本轮发送，恢复后保留 SDK 文件消息", async t => {
  const image = { type: "file", mediaType: "image/png", url: "data:image/png;base64,aGVsbG8=" };
  let request;
  t.mock.method(globalThis, "fetch", async (url, options) => {
    if (options.method === "POST") { request = JSON.parse(options.body); return sse(); }
    return Response.json({ ...final(), id: request.id, messages: [{ id: request.messages[0].id, role: "user", parts: [image] }] });
  });
  const c = new AssistantConversation();
  assert.equal(await c.send("", null, undefined, [image]), "accepted");
  assert.deepEqual(request.messages[0].parts, [image]);
  assert.deepEqual(c.chat.messages[0].parts, [image]);
});

for (const withImage of [false, true]) test(`完成确认后不读取快照，可连续发送${withImage ? "图片" : "文字"}`, async t => {
  let posts = 0;
  const requests = [];
  t.mock.method(globalThis, "fetch", async (url, options) => {
    requests.push([url, options.method]);
    assert.equal(options.method, "POST", "正常完成不能读取会话快照");
    const body = JSON.parse(options.body);
    assert.equal(body.messages.length, 1);
    assert.equal(body.pydanticAiEntryId, posts ? "a1" : null);
    const assistantMessageId = `a${++posts}`;
    return sse([
      { type: "start", messageId: assistantMessageId, messageMetadata: { created_at: stamp } },
      { type: "start-step" },
      { type: "tool-input-available", toolCallId: `tool-${posts}`, toolName: "propose_rhythm_exercise", input: {} },
      { type: "tool-output-available", toolCallId: `tool-${posts}`, output: { generated_exercise: { id: `exercise-${posts}` } } },
      { type: "finish-step" },
      ...events.slice(1, -1),
      { type: "data-conversation-saved", transient: true, data: { conversation_id: body.id, entry_ids: ["entry", assistantMessageId] } },
      { type: "finish" },
    ]);
  });
  const c = new AssistantConversation();
  const images = withImage ? [{ type: "file", mediaType: "image/png", url: "data:image/png;base64,aGVsbG8=" }] : [];
  for (let i = 0; i < 2; i++) assert.equal(await c.send("问题", snapshot, undefined, images), "accepted");
  assert.equal(requests.length, 2);
  assert.equal(c.chat.messages.length, 4);
  assert.equal(c.chat.messages[1].parts.find(part => part.type === "tool-propose_rhythm_exercise").output.generated_exercise.id, "exercise-1");
  assert.equal(c.getSnapshot().needsSync, false);
  assert.equal(c.getSnapshot().session.head_id, "a2");
  assert.equal(c.getSnapshot().acceptedInput.metadata.created_at, stamp);
  assert.ok(c.chat.messages.every(message => message.metadata.created_at === stamp));
  assert.ok(c.chat.messages.every(message => message.parts.every(part => !part.type.startsWith("data-"))));
  if (withImage) assert.equal(c.chat.messages[0].parts.filter(part => part.type === "file").length, 1);
});

test("重命名同步当前会话且保留消息，失败或迟到结果不覆盖其他会话", async t => {
  let fail = false, release;
  t.mock.method(globalThis, "fetch", async (url, options) => {
    if (options.method === "PUT") {
      if (fail) return new Response(null, { status: 503 });
      if (release !== undefined) await new Promise(resolve => { release = resolve; });
      return Response.json({ id: "session1", title: "我的训练", updated_at: stamp });
    }
    return Response.json({ ...final(), id: url.endsWith("session2") ? "session2" : "session1" });
  });
  const conversation = new AssistantConversation();
  await conversation.open("session1");
  const messages = conversation.chat.messages;
  await conversation.rename("session1", "我的训练", new AbortController().signal);
  assert.equal(conversation.getSnapshot().session.title, "我的训练");
  assert.equal(conversation.chat.messages, messages);
  fail = true;
  await assert.rejects(conversation.rename("session1", "不会保存", new AbortController().signal));
  assert.equal(conversation.getSnapshot().session.title, "我的训练");
  fail = false; release = null;
  const pending = conversation.rename("session1", "我的训练", new AbortController().signal);
  await conversation.open("session2");
  release(); await pending;
  assert.equal(conversation.getSnapshot().session.id, "session2");
  assert.notEqual(conversation.getSnapshot().session.title, "我的训练");
});
