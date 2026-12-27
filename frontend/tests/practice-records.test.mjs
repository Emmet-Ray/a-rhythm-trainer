import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import assert from "node:assert/strict";
import { after, test } from "node:test";
import { createServer } from "vite";
import { createElement } from "react";
import { renderToStaticMarkup as renderStatic } from "react-dom/server";
import { MemoryRouter } from "react-router";

const server = await createServer({
  configFile: false,
  server: { middlewareMode: true, watch: null, ws: false },
  optimizeDeps: { noDiscovery: true, include: [] },
});
after(() => server.close());
const { recordKey, exerciseVersion, recordTappingAttempt, recordDictationEvent } = await server.ssrLoadModule(
  "/src/practice-records/practiceRecords.ts",
);
const { default: PracticeRecordsPage } = await server.ssrLoadModule(
  "/src/pages/PracticeRecordsPage.tsx",
);
const { default: LocalDataSettings } = await server.ssrLoadModule(
  "/src/settings/LocalDataSettings.tsx",
);
const { createDictationState, restoreDictation, dictationBinding } =
  await server.ssrLoadModule("/src/practice/DictationState.ts");

const exercise = {
  timeSignature: { beats: 4, beatType: 4 },
  measures: [
    { elements: [{ kind: "note", noteValue: "whole" }] },
    { elements: [{ kind: "note", noteValue: "whole" }] },
  ],
};
const context = { source: "custom", exerciseId: "test", title: "两小节" };
const at = "2026-09-16T00:00:00.000Z";
const later = "2026-09-17T00:00:00.000Z";
const attempt = {
  id: "round-1",
  completedAt: at,
  bpm: 60,
  timingWindows: { perfectMs: 50, hitMs: 150 },
  targetCount: 2,
  hitCount: 0,
  missCount: 2,
  wrongTapCount: 0,
  passed: false,
};
test("迟到修正只替换同一轮，不回退最近时间或修改旧快照", () => {
  const first = recordTappingAttempt(null, context, exercise, attempt);
  const second = recordTappingAttempt(first, context, exercise, {
    ...attempt, id: "round-2", completedAt: later, bpm: 90, metronomeEnabled: true,
  });
  const corrected = recordTappingAttempt(second, context, exercise, {
    ...attempt, hitCount: 2, missCount: 0, passed: true,
  });
  assert.equal(corrected.startedAt, at);
  assert.equal(corrected.updatedAt, later);
  assert.deepEqual(corrected.attempts.map(a => [a.id, a.passed, a.bpm]), [
    ["round-1", true, 60], ["round-2", false, 90],
  ]);
  assert.equal(first.attempts[0].passed, false);
});

test("内容版本不受属性顺序、显式零附点影响；拍号和小节内容参与版本", () => {
  const equivalent = {
    measures: exercise.measures.map(() => ({
      elements: [{ dots: 0, noteValue: "whole", kind: "note" }],
    })),
    timeSignature: { beatType: 4, beats: 4 },
  };
  assert.equal(exerciseVersion(equivalent), exerciseVersion(exercise));
  assert.notEqual(
    exerciseVersion({ ...exercise, measures: exercise.measures.slice(0, 1) }),
    exerciseVersion(exercise),
  );
  assert.notEqual(
    recordKey(context, exercise, "tapping"),
    recordKey(context, exercise, "dictation"),
  );
  assert.notEqual(
    recordKey(context, exercise, "tapping"),
    recordKey({ ...context, source: "preset" }, exercise, "tapping"),
  );
});

function hear(record, event, time = at) {
  return recordDictationEvent(record, context, exercise, "answer", event, time);
}

test("听写累计整题与单小节播放次数，分别保存不同设置", () => {
  const play = { type: "play", scope: "all", bpm: 60, metronomeEnabled: true };
  const first = hear(null, play);
  const second = hear(first, { ...play, scope: 0 });
  const result = hear(second, { ...play, bpm: 80, metronomeEnabled: false }, later);
  const [answer] = result.attempts;
  assert.deepEqual(answer.measures.map(m => m.questionPlayCount), [3, 2]);
  assert.deepEqual(answer.playbackSettings, [
    { bpm: 60, metronomeEnabled: true, count: 2 },
    { bpm: 80, metronomeEnabled: false, count: 1 },
  ]);
  assert.equal(first.attempts[0].playbackSettings[0].count, 1);
  assert.equal(answer.startedAt, at);
  assert.equal(answer.completedAt, null);
  assert.throws(() => hear(first, { ...play, scope: 2 }), /小节不存在/);
});

test("编辑不创建尝试，清除判定时保留作答快照和验证次数", () => {
  const answerMeasures = [[{ kind: "note", noteValue: "quarter" }], []];
  const edit = { type: "edit", measureIndex: 0, answerMeasures };
  assert.equal(hear(null, edit), null);
  const verify = { type: "verify", measureIndex: 0, correct: false };
  const initial = hear(null, verify);
  assert.equal(hear(initial, verify, later), initial);
  const edited = hear(initial, edit, later);
  answerMeasures[0].length = 0;
  assert.equal(edited.updatedAt, at);
  assert.equal(edited.attempts[0].answerMeasures[0].length, 1);
  assert.deepEqual(edited.attempts[0].measures[0], {
    questionPlayCount: 0, verificationCount: 1, verdict: "unchecked",
  });
  const viewed = hear(edited, { type: "view-answer" });
  assert.equal(hear(viewed, { type: "view-answer" }, later), viewed);
  const corrected = hear(viewed, { ...verify, correct: true });
  assert.equal(corrected.attempts[0].viewedAnswer, true);
  assert.equal(corrected.attempts[0].measures[0].verificationCount, 2);
});

test("全部小节正确后冻结本次作答，复盘不再改写成绩", () => {
  const first = hear(null, { type: "verify", measureIndex: 0, correct: true });
  const completed = hear(first, { type: "verify", measureIndex: 1, correct: true }, later);
  assert.equal(completed.attempts[0].completedAt, later);
  for (const event of [{ type: "play", scope: "all" }, { type: "view-answer" }, { type: "edit", measureIndex: 0 }]) {
    assert.equal(hear(completed, event), completed);
  }
});

test("作答临时状态只随站内草稿恢复，新草稿不继承判定", () => {
  const empty = createDictationState(exercise);
  const state = { ...empty, measureVerdicts: ["correct", "incorrect"] };
  const binding = dictationBinding("test", exercise);
  assert.equal(restoreDictation({ binding, state }, binding, empty), state);
  assert.equal(restoreDictation(null, binding, empty), empty);
  assert.deepEqual(createDictationState(exercise).measureVerdicts, [
    "unchecked",
    "unchecked",
  ]);
});

test("记录与本地数据按需读取，初始状态不把未加载当作空历史", () => {
  const render = component => renderToStaticMarkup(createElement(MemoryRouter, null, createElement(component)));
  assert.match(render(LocalDataSettings), /data-pending="true"/);
  const records = render(PracticeRecordsPage);
  assert.match(records, /data-navigation-pending/);
  assert.doesNotMatch(records, /正在读取练习记录/);
  assert.doesNotMatch(records, /暂无练习记录/);
  assert.match(records, /aria-label="时间范围"/);
  assert.match(records, /aria-label="练习模式"/);
});

function withQueryClient(element) { return createElement(QueryClientProvider, { client: new QueryClient({ defaultOptions: { queries: { retry: false } } }) }, element); }
function renderToStaticMarkup(element) { return renderStatic(withQueryClient(element)); }
