import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import assert from "node:assert/strict";
import { after, test } from "node:test";
import { createServer } from "vite";
import { createElement } from "react";
import { renderToStaticMarkup as renderStatic } from "react-dom/server";
import { MemoryRouter } from "react-router";

const server = await createServer({ configFile: false, server: { middlewareMode: true, watch: null, ws: false }, optimizeDeps: { noDiscovery: true, include: [] } });
after(() => server.close());
const { summaryAchievement } = await server.ssrLoadModule("/src/practice-records/practiceRecordStorage.ts");
const { recordKey } = await server.ssrLoadModule("/src/practice-records/practiceRecords.ts");
const { ExerciseHistory } = await server.ssrLoadModule("/src/practice-records/ExerciseHistory.tsx");
const { PresetQuestionNavigation } = await server.ssrLoadModule("/src/exercise-workspace/PresetQuestionNavigation.tsx");
const { canUsePracticeShortcut, practiceShortcutAction } = await server.ssrLoadModule("/src/practice/usePracticeShortcuts.ts");
const { measureForShortcut } = await server.ssrLoadModule("/src/practice/useDictationShortcuts.ts");
const exercise = { timeSignature: { beats: 4, beatType: 4 }, measures: [{ elements: [{ kind: "note", noteValue: "whole" }] }] };

test("练习操作使用独立字母键，方向键由小节和速度控件处理", () => {
  for (const [code, action] of Object.entries({ KeyH: "practice", KeyL: "listen", KeyS: "stop", KeyP: "previous", KeyN: "next", KeyA: "answer", KeyV: "verify", KeyR: "reference", KeyB: "scope" })) {
    assert.equal(practiceShortcutAction(code), action);
  }
  for (const code of ["Escape", "ArrowLeft", "ArrowRight", "Space"]) assert.equal(practiceShortcutAction(code), undefined);
});

test("听写小节快捷键支持长题目，不越界或循环", () => {
  for (let digit = 1; digit <= 9; digit++) {
    assert.equal(measureForShortcut("Digit" + digit, 0, 10), digit - 1);
    assert.equal(measureForShortcut("Numpad" + digit, 0, 10), digit - 1);
  }
  assert.equal(measureForShortcut("ArrowRight", 8, 10), 9);
  assert.equal(measureForShortcut("ArrowLeft", 9, 10), 8);
  for (const code of ["Digit0", "Digit5", "ArrowLeft", "KeyD"]) assert.equal(measureForShortcut(code, 0, 4), undefined);
  assert.equal(measureForShortcut("ArrowRight", 3, 4), undefined);
  assert.equal(measureForShortcut("Digit1", 0, 0), undefined);
});

test("听写播放与验证按钮显示共享键位，通用编辑播放器默认不启用快捷键", async () => {
  const { RhythmDictation } = await server.ssrLoadModule("/src/practice/RhythmDictation.tsx");
  const { default: Playback } = await server.ssrLoadModule("/src/practice/RhythmPlayback.tsx");
  const html = renderToStaticMarkup(createElement(RhythmDictation, { exercise, bpm: 60 }));
  assert.match(html, /title="播放题目（L）" aria-keyshortcuts="L"/);
  assert.match(html, /title="播放我的答案（A）" aria-keyshortcuts="A" disabled=""/);
  assert.match(html, /title="验证当前小节（V）" aria-keyshortcuts="V"/);
  assert.match(html, /title="查看答案（R）" aria-keyshortcuts="R"/);
  const editor = renderToStaticMarkup(createElement(Playback, {
    options: [{ id: "preview", label: "试听", stopLabel: "停止", measures: exercise.measures.map(item => item.elements) }],
    timeSignature: exercise.timeSignature, bpm: 60,
  }));
  assert.doesNotMatch(editor, /aria-keyshortcuts/);
});

test("快捷键说明只展示当前工作区支持的操作", async () => {
  const { default: Help } = await server.ssrLoadModule("/src/exercise-workspace/PracticeShortcutHelp.tsx");
  const render = (mode, source) => renderToStaticMarkup(createElement(Help, { mode, source }));
  const tapping = render("tapping", "preset");
  for (const key of ["H", "L", "S", "P", "N", "空格"]) assert.ok(tapping.includes(">" + key + "<"));
  const random = render("dictation", "random");
  assert.match(random, /换一题/);
  assert.doesNotMatch(random, /上一题|击拍练习/);
  const dictation = render("dictation", "custom");
  const groups = html => [...html.matchAll(/<dl aria-label="([^"]+)">/g)].map(match => match[1]);
  assert.deepEqual(groups(dictation), ["播放", "核对答案", "小节", "音符输入", "删除与清空", "速度"]);
  assert.deepEqual(groups(random), [...groups(dictation), "切换题目"]);
  assert.deepEqual(groups(tapping), ["击拍与试听", "速度", "切换题目"]);
  for (const key of ["L", "A", "S", "V", "R", "Q W D F G", "Shift + 音符键", ".", "T", "Backspace", "Shift+Backspace", "1–9", "← →"]) assert.ok(dictation.includes(">" + key + "<"));
  assert.match(dictation, /仅播放当前小节.*?<kbd>B<\/kbd>/);
  for (const mode of [dictation, tapping]) {
    assert.match(mode, /调速 1 BPM.*?<kbd>↑ ↓<\/kbd>/);
    assert.match(mode, /调速 5 BPM.*?<kbd>Shift \+ ↑ \/ ↓<\/kbd>/);
  }
  assert.doesNotMatch(tapping, /查看答案|返回作答|对应休止符|Backspace|仅播放当前小节/);
  assert.doesNotMatch(dictation, /上一题|下一题|击拍练习/);
  assert.doesNotMatch(render("tapping", "custom"), /上一题|下一题/);
});

test("历史成就保留已通过，与最后一次结果无关；听写优先显示独立完成", () => {
  assert.equal(summaryAchievement(), "");
  assert.equal(summaryAchievement({ mode: "tapping", passedCount: 0 }), "");
  assert.equal(summaryAchievement({ mode: "tapping", passedCount: 1 }), "已通过");
  assert.equal(summaryAchievement({ mode: "dictation", completedCount: 0 }), "");
  assert.equal(summaryAchievement({ mode: "dictation", completedCount: 1 }), "已完成");
  assert.equal(summaryAchievement({ mode: "dictation", independentCount: 1, completedCount: 2 }), "已独立完成");
});

test("快捷键帮助属于练习题头，训练工具栏不重复显示入口", async () => {
  const { PracticeHeading } = await server.ssrLoadModule("/src/exercise-workspace/PracticeHeading.tsx");
  const { default: Trainer } = await server.ssrLoadModule("/src/practice/RhythmTrainer.tsx");
  const { RhythmDictation } = await server.ssrLoadModule("/src/practice/RhythmDictation.tsx");
  for (const [Component, mode] of [[Trainer, "tapping"], [RhythmDictation, "dictation"]]) {
    assert.doesNotMatch(renderToStaticMarkup(createElement(Component, { exercise: null, bpm: 60 })), /查看快捷键/);
    const html = renderToStaticMarkup(createElement(PracticeHeading, {
      title: "练习", history: { context: { source: "preset", exerciseId: "one", title: "练习" }, exercise, mode },
    }));
    assert.equal((html.match(/aria-label="查看快捷键"/g) ?? []).length, 1);
    assert.ok(html.indexOf('练习历史') < html.indexOf('aria-label="查看快捷键"'));
    assert.match(html, /快捷键<\/button>/);
  }
  assert.doesNotMatch(renderToStaticMarkup(createElement(PracticeHeading, { title: "编辑练习" })), /查看快捷键/);
});

test("历史尚未加载时，历史插槽仍保留题名与题头操作", async () => {
  const { PracticeHeading } = await server.ssrLoadModule("/src/exercise-workspace/PracticeHeading.tsx");
  const html = renderToStaticMarkup(createElement(MemoryRouter, null,
      createElement(PracticeHeading, {
        backTo: "/preset", backLabel: "预设练习", title: "四分音符",
        history: { context: { source: "preset", exerciseId: "one", title: "四分音符" }, exercise, mode: "tapping" },
      }, createElement("button", null, "下一题"))));
  assert.match(html, /<h1>四分音符<\/h1>/);
  assert.match(html, /下一题/);
  assert.doesNotMatch(html, /已通过/);
});

test("题头历史匹配隔离来源、模式、随机题 ID 和内容版本", () => {
  const context = { source: "preset", exerciseId: "one", title: "题目" };
  const key = recordKey(context, exercise, "tapping");
  assert.notEqual(key, recordKey(context, exercise, "dictation"));
  assert.notEqual(key, recordKey({ ...context, source: "custom" }, exercise, "tapping"));
  assert.notEqual(recordKey({ ...context, source: "random" }, exercise, "tapping"), recordKey({ ...context, source: "random", exerciseId: "two" }, exercise, "tapping"));
  assert.notEqual(key, recordKey(context, { ...exercise, measures: [...exercise.measures, ...exercise.measures] }, "tapping"));
});

test("预设导航不越过传入主题边界，首尾禁用；单题两侧均禁用", () => {
  const render = (ids, id) => renderToStaticMarkup(createElement(MemoryRouter, null, createElement(PresetQuestionNavigation, { questions: ids.map(id => ({ id })), questionId: id })));
  assert.match(render(["a", "b"], "a"), /disabled=""[^>]*title="上一题/);
  assert.doesNotMatch(render(["a", "b"], "a"), /disabled=""[^>]*title="下一题/);
  assert.match(render(["a", "b"], "b"), /disabled=""[^>]*title="下一题/);
  assert.equal((render(["a"], "a").match(/disabled=""/g) ?? []).length, 2);
});



test("快捷键避开弹窗、输入控件、组合输入、长按与系统修饰键", () => {
  const previousDocument = globalThis.document;
  const previousElement = globalThis.HTMLElement;
  const dialogs = [];
  let popover = false;
  class Element { isContentEditable = false; closest() { return null; } }
  globalThis.document = {
    querySelector: selector => popover && selector.includes(":popover-open") ? {} : null,
    querySelectorAll: selector => selector === "dialog:modal" ? dialogs : [],
  };
  globalThis.HTMLElement = Element;
  try {
    assert.equal(canUsePracticeShortcut({}), true);
    for (const flag of ["defaultPrevented", "repeat", "isComposing", "ctrlKey", "metaKey", "shiftKey", "altKey"]) assert.equal(canUsePracticeShortcut({ code: "KeyL", [flag]: true }), false);
    const practice = new Element();
    dialogs.push(practice);
    assert.equal(canUsePracticeShortcut({}), false);
    assert.equal(canUsePracticeShortcut({}, practice), true);
    dialogs.push(new Element());
    assert.equal(canUsePracticeShortcut({}, practice), false);
    dialogs.length = 0;
    popover = true;
    assert.equal(canUsePracticeShortcut({}), false);
    popover = false;
    const target = new Element();
    target.isContentEditable = true;
    assert.equal(canUsePracticeShortcut({ target }), false);
    target.isContentEditable = false;
    for (const selector of ["input", "textarea", "select", "[role='combobox']", "[role='listbox']", "[role='menu']"]) {
      target.closest = selectors => selectors.split(", ").some(rule => rule.split(":not(")[0] === selector) ? target : null;
      assert.equal(canUsePracticeShortcut({ target }), false, selector);
    }
    for (const selector of ["button", "a"]) {
      target.closest = selectors => selectors.split(", ").includes(selector) ? target : null;
      assert.equal(canUsePracticeShortcut({ target }), true, selector);
    }
  } finally { globalThis.document = previousDocument; globalThis.HTMLElement = previousElement; }
});

test("历史尚未加载时入口禁用，不伪装成无历史", () => {
  const html = renderToStaticMarkup(createElement(ExerciseHistory, { context: { source: "preset", exerciseId: "a", title: "题目" }, exercise, mode: "tapping", children: ({ action }) => action }));
  assert.match(html, /disabled/);
  assert.doesNotMatch(html, /暂无记录/);
});

function withQueryClient(element) { return createElement(QueryClientProvider, { client: new QueryClient({ defaultOptions: { queries: { retry: false } } }) }, element); }
function renderToStaticMarkup(element) { return renderStatic(withQueryClient(element)); }
