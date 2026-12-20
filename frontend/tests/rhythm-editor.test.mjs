import assert from "node:assert/strict";
import { test } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createServer } from "vite";

const server = await createServer({
  configFile: false,
  server: { middlewareMode: true, watch: null, ws: false },
  optimizeDeps: { noDiscovery: true, include: [] },
});
let editor;
let input;
try {
  editor = await server.ssrLoadModule("/src/practice/RhythmEditor.tsx");
  input = await server.ssrLoadModule("/src/practice/RhythmEditorInput.ts");
} finally {
  await server.close();
}

test("输入限制提示保留在音符工具之前，不放在删除按钮之后", () => {
  const html = renderToStaticMarkup(createElement(editor.RhythmEditor, {
    measures: [[]], timeSignature: { beats: 4, beatType: 4 }, selectedMeasureIndex: 0,
    onSelectMeasure() {}, onChange() {},
  }));
  assert.match(html, /class="rhythm-editor-controls"><p class="rhythm-editor-input-message" role="status"><\/p>/);
  assert.ok(html.indexOf('class="rhythm-editor-input-message"') < html.indexOf('aria-label="添加音符"'));
  assert.equal((html.match(/class="rhythm-editor-input-message"/g) ?? []).length, 1);
});

test("只读预览保留草稿和工具占位，但阻止操作隐藏内容", () => {
  const html = renderToStaticMarkup(createElement(editor.RhythmEditor, {
    measures: [[]], timeSignature: { beats: 4, beatType: 4 }, selectedMeasureIndex: 0,
    onSelectMeasure() {}, onChange() {}, preview: createElement("section", null, "参考答案"),
  }));
  assert.match(html, /class="rhythm-editor-draft" inert="" style="visibility:hidden"/);
  assert.match(html, /class="rhythm-editor-controls" inert="" style="visibility:hidden"/);
  assert.match(html, /class="rhythm-editor-preview"><section>参考答案<\/section>/);
  assert.match(html, /aria-label="小节 1" aria-pressed="true"/);
});

test("编辑器支持五种音符和休止符，以及二分、四分、八分音符的单附点", () => {
  for (const kind of ["note", "rest"]) {
    for (const noteValue of ["whole", "half", "quarter", "eighth", "sixteenth"]) {
      assert.equal(editor.canEditRhythmElements([{ kind, noteValue }]), true);
      assert.equal(editor.canEditRhythmElements([{ kind, noteValue, dots: 1 }]),
        kind === "note" && ["half", "quarter", "eighth"].includes(noteValue));
    }
  }
});

test("编辑器支持非拍头三连音，拒绝不支持的组内容；检查不修改草稿", () => {
  const note = { kind: "note", noteValue: "eighth" };
  const triplet = { kind: "triplet", notes: [note, note, note] };
  const elements = [note, triplet];
  const before = structuredClone(elements);
  assert.equal(editor.canEditRhythmElements(elements), true);
  for (const notes of [[note, note], [note, note, { ...note, kind: "rest" }],
    [note, note, { ...note, dots: 1 }], [note, note, { ...note, noteValue: "quarter" }]]) {
    assert.equal(editor.canEditRhythmElements([{ kind: "triplet", notes }]), false);
  }
  assert.deepEqual(elements, before);
  assert.equal(editor.canEditRhythmElements([]), true);
});

test("无小节时显示调用方的空态，保留但禁用输入，不触发修改或选择", () => {
  const html = renderToStaticMarkup(createElement(editor.RhythmEditor, {
    measures: [],
    timeSignature: { beats: 4, beatType: 4 },
    selectedMeasureIndex: 0,
    emptyContent: createElement("p", null, "请先生成题目"),
    onChange: () => assert.fail("不得修改"),
    onSelectMeasure: () => assert.fail("不得选择"),
  }));
  assert.match(html, /请先生成题目/);
  assert.doesNotMatch(html, /rhythm-answer-notation/);
  const buttons = html.match(/<button\b[^>]*>/g);
  assert.equal(buttons.length, 24);
  assert.ok(buttons.every((button) => button.includes('disabled=""')));
});

test("清空按钮只在当前小节有内容时可用，不受其他小节内容影响", () => {
  const note = { kind: "note", noteValue: "quarter" };
  for (const [measures, selectedMeasureIndex, disabled] of [
    [[], 0, true], [[[], [note]], 0, true], [[[], [note]], 1, false],
    [[[note], []], 0, false], [[[note], []], 1, true],
  ]) {
    const html = renderToStaticMarkup(createElement(editor.RhythmEditor, {
      measures, selectedMeasureIndex, timeSignature: { beats: 4, beatType: 4 },
      onChange: () => assert.fail("渲染不应清空"), onSelectMeasure: () => {},
    }));
    const button = html.match(/<button\b[^>]*aria-label="清空当前小节"[^>]*>/)[0];
    assert.equal(button.includes('disabled=""'), disabled);
  }
});

test("符号按钮保留中文名称和提示，装饰图形不代替按钮的可访问名称", () => {
  const html = renderToStaticMarkup(createElement(editor.RhythmEditor, {
    measures: [[]], timeSignature: { beats: 4, beatType: 4 }, selectedMeasureIndex: 0,
    onChange: () => assert.fail("渲染不得修改草稿"), onSelectMeasure: () => {},
  }));
  for (const label of ["全音符", "二分音符", "四分音符", "八分音符", "十六分音符",
    "全休止符", "二分休止符", "四分休止符", "八分休止符", "十六分休止符", "小三连"]) {
    assert.match(html, new RegExp(`<button[^>]*aria-label="${label}"[^>]*title="${label}"[^>]*><span[^>]*aria-hidden="true"`));
    assert.doesNotMatch(html, new RegExp(`>${label}</button>`));
  }
  assert.match(html, /aria-label="附点"[^>]*disabled=""[^>]*aria-pressed="false"/);
  for (const label of ["删除末尾", "清空当前小节"]) {
    assert.match(html, new RegExp(`<button[^>]*aria-label="${label}"[^>]*title="${label}"[^>]*><svg[^>]*aria-hidden="true"`));
  }
  assert.ok(html.indexOf('aria-label="小三连"') < html.indexOf('aria-label="附点"'));
  assert.ok(html.indexOf('aria-label="附点"') < html.indexOf('aria-label="添加休止符"'));
  assert.equal((html.match(/class="rhythm-symbol"/g) ?? []).length, 22);
  assert.doesNotMatch(html, /rhythm-editor-row-label/);
  assert.match(html, /role="group" aria-label="添加音符"/);
  assert.match(html, /role="group" aria-label="添加休止符"/);
});

test("十种常见节奏型展开为普通音符，一拍和两拍组合均整组拒绝超拍", () => {
  const signature = { beats: 4, beatType: 4 };
  assert.equal(input.rhythmInputPatterns.length, 10);
  for (const pattern of input.rhythmInputPatterns) {
    const twoBeatPattern = ["大附点", "反大附点", "大切分"].includes(pattern.label);
    const existing = [{ kind: "note", noteValue: "half" }, ...(twoBeatPattern ? [] : [{ kind: "note", noteValue: "quarter" }])];
    const before = structuredClone(pattern.events);
    assert.equal(editor.canEditRhythmElements(pattern.events), true);
    assert.ok(pattern.events.every(event => event.kind === "note"));
    const full = input.appendRhythmInput(existing, pattern.events, signature);
    assert.deepEqual(full, [...existing, ...pattern.events]);
    assert.equal(input.appendRhythmInput(full, [{ kind: "note", noteValue: "sixteenth" }], signature), null);
    const crowded = [...existing, { kind: "note", noteValue: "sixteenth" }];
    assert.equal(input.appendRhythmInput(crowded, pattern.events, signature), null);
    assert.equal(crowded.length, existing.length + 1);
    full[existing.length].noteValue = "whole";
    assert.deepEqual(pattern.events, before);
  }
});

test("快捷组合可逐个删除末尾，非拍头插入不改变顺序或补齐时值", () => {
  const current = [{ kind: "rest", noteValue: "eighth" }];
  const pattern = input.rhythmInputPatterns.find(p => p.id === "eighth-two-sixteenths");
  const result = input.appendRhythmInput(current, pattern.events, { beats: 3, beatType: 4 });
  assert.deepEqual(result.slice(0, -1), [...current, ...pattern.events.slice(0, -1)]);
  assert.deepEqual(current, [{ kind: "rest", noteValue: "eighth" }]);
});

test("常见节奏型常驻展示、有可访问名称且不使用页签", () => {
  const html = renderToStaticMarkup(createElement(editor.RhythmEditor, {
    measures: [[]], timeSignature: { beats: 4, beatType: 4 }, selectedMeasureIndex: 0,
    onChange() {}, onSelectMeasure() {},
  }));
  assert.match(html, /aria-label="常见节奏型"/);
  assert.doesNotMatch(html, /role="tab/);
  for (const pattern of input.rhythmInputPatterns) {
    assert.ok(html.includes(`aria-label="${pattern.label}" title="${pattern.label}"`));
  }
});

test("附点改为符号后仍按末尾音符控制禁用状态", () => {
  for (const [event, disabled, pressed] of [
    [{ kind: "note", noteValue: "quarter" }, false, false],
    [{ kind: "note", noteValue: "eighth" }, false, false],
    [{ kind: "rest", noteValue: "quarter" }, true, false],
  ]) {
    const html = renderToStaticMarkup(createElement(editor.RhythmEditor, {
      measures: [[event]], timeSignature: { beats: 4, beatType: 4 }, selectedMeasureIndex: 0,
      onChange: () => {}, onSelectMeasure: () => {},
    }));
    const button = html.match(/<button[^>]*aria-label="附点"[^>]*>/)[0];
    assert.equal(button.includes('disabled=""'), disabled);
    assert.ok(button.includes(`aria-pressed="${pressed}"`));
  }
});
