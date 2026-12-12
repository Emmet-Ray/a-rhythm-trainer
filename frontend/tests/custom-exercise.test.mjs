import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import assert from "node:assert/strict";
import { after, test } from "node:test";
import { createElement } from "react";
import { renderToReadableStream as renderStream, renderToStaticMarkup as renderStatic } from "react-dom/server";
import { MemoryRouter, Route, Routes } from "react-router";
import { createServer } from "vite";
import { readFile } from "node:fs/promises";

const server = await createServer({
  configFile: false,
  server: { middlewareMode: true, watch: null, ws: false },
  optimizeDeps: { noDiscovery: true, include: [] },
});
after(() => server.close());
const { default: CustomPracticePage } = await server.ssrLoadModule("/src/pages/CustomPracticePage.tsx");
const { SuccessToast } = await server.ssrLoadModule("/src/ui/SuccessToast.tsx");

const { default: PracticeSettings } = await server.ssrLoadModule("/src/practice/PracticeSettings.tsx");
const { default: RhythmPlayback } = await server.ssrLoadModule("/src/practice/RhythmPlayback.tsx");
const { default: PracticeCue } = await server.ssrLoadModule("/src/practice/PracticeCue.tsx");
const { default: PracticeResult } = await server.ssrLoadModule("/src/practice/PracticeResult.tsx");
const { RhythmDraftScore } = await server.ssrLoadModule("/src/rhythm/notation/RhythmDraftScore.tsx");
const { default: App } = await server.ssrLoadModule("/src/App.tsx");
const { default: SiteNavigation } = await server.ssrLoadModule("/src/navigation/SiteNavigation.tsx");
const { default: SettingsPage } = await server.ssrLoadModule("/src/pages/SettingsPage.tsx");
const { VisitsContext } = await server.ssrLoadModule("/src/navigation/usePageNavigation.ts");
const { PageVisits } = await server.ssrLoadModule("/src/navigation/PageVisits.ts");
const { default: PracticeWorkspace } = await server.ssrLoadModule("/src/exercise-workspace/PracticeWorkspace.tsx");
const { dictationBinding } = await server.ssrLoadModule("/src/practice/DictationState.ts");
const { default: RhythmScore } = await server.ssrLoadModule("/src/rhythm/notation/RhythmScore.tsx");
const { createExerciseTimeline } = await server.ssrLoadModule("/src/rhythm/RhythmTiming.ts");
const { PracticeHeading } = await server.ssrLoadModule("/src/exercise-workspace/PracticeHeading.tsx");
// SSR 不运行 effect；先通过真实读取入口准备题库，再验证就绪页的标记。
const { presetCatalogStore } = await server.ssrLoadModule("/src/exercises/presetCatalogStore.ts");
const originalFetch = globalThis.fetch;
try {
  const json = await readFile(new URL("../../content/preset-exercises.json", import.meta.url), "utf8");
  globalThis.fetch = async () => new Response(json);
  await presetCatalogStore.load();
} finally {
  globalThis.fetch = originalFetch;
}

// 导航和状态文案不依赖图标库生成的 SVG 路径与属性顺序。
const withoutSvg = html => html.replace(/<svg\b[^]*?<\/svg>/g, "");

test("保存通知保留状态朗读并提供有名称的关闭按钮", () => {
  const html = renderToStaticMarkup(createElement(SuccessToast, { message: "修改已保存" }));
  assert.match(html, /role="status" aria-live="polite"/);
  assert.match(html, /修改已保存/);
  assert.match(html, /<button[^>]*type="button" aria-label="关闭提示"/);
  assert.match(html, /lucide-x[^>]*aria-hidden="true"/);
});

test("高频操作在各模式保留文字并提供不参与朗读的图标", async () => {
  for (const [path, labels] of [
    ["/preset/basic-values-01", ["击拍练习", "试听"]],
    ["/preset/dictation-basic-values-01", ["播放题目", "播放我的答案"]],
    ["/random/tapping", ["击拍练习", "试听", "换一题", "生成设置"]],
    ["/random/dictation", ["播放题目", "播放我的答案", "换一题", "生成设置", "验证当前小节", "查看答案"]],
    ["/custom/tapping", ["新建练习"]],
    ["/custom/dictation", ["新建练习"]],
    ["/custom/tapping/new", ["试听", "保存练习"]],
    ["/custom/dictation/new", ["试听", "保存练习"]],
  ]) {
    const html = path.startsWith("/custom/")
      ? await renderPage(path, path.endsWith("/new") ? "/custom/:mode/new" : "/custom/:mode")
      : await renderApp(path);
    const controls = html.match(/<(?:button|a)\b[^]*?<\/(?:button|a)>/g) ?? [];
    for (const label of labels) {
      const control = controls.find(item => item.includes("<svg") && withoutSvg(item).replace(/<[^>]*>/g, "").trim() === label);
      assert.ok(control, `${path}: ${label}`);
      assert.match(control, /<svg[^>]*aria-hidden="true"[^>]*focusable="false"/);
      assert.equal((control.match(/<svg\b/g) ?? []).length, 1);
    }
  }
});

test("共用题头只显示返回入口和原题名，无题名时不补模式标题", () => {
  for (const title of [undefined, "练习 1", "很长的自定义题目".repeat(12)]) {
    const html = renderToStaticMarkup(createElement(MemoryRouter, null,
      createElement(PracticeHeading, { backTo: "/random", backLabel: "随机练习", title })));
    assert.match(withoutSvg(html), /href="\/random"[^>]*>随机练习/);
    assert.match(html, /<svg[^>]*aria-hidden="true"[^>]*focusable="false"/);
    if (title) assert.ok(html.includes(`<h1>${title}</h1>`));
    else assert.doesNotMatch(html, /<h1/);
    assert.doesNotMatch(html, /eyebrow|击拍练习|节奏听写/);
  }
});

test("共用谱面列出所有小节导航，受控选择与只读浏览独立", () => {
  for (const count of [1, 2, 4]) {
    const props = { measures: Array.from({ length: count }, () => []), timeSignature: { beats: 4, beatType: 4 } };
    const html = renderToStaticMarkup(createElement(RhythmDraftScore, { ...props, selectedMeasureIndex: count - 1, onSelectMeasure() {} }));
    assert.equal((html.match(/aria-label="跳到小节 /g) ?? []).length, count);
    assert.match(html, new RegExp(`aria-label="跳到小节 ${count}" aria-pressed="true"`));
    assert.ok(html.indexOf('aria-label="小节导航"') < html.indexOf('class="rhythm-draft-viewport"'));
    const reference = renderToStaticMarkup(createElement(RhythmDraftScore, { ...props, navigationLabel: "参考答案" }));
    assert.match(reference, /参考答案/);
    assert.match(reference, /aria-label="跳到小节 1" aria-pressed="true"/);
    assert.doesNotMatch(reference, /class="rhythm-measure-selection"/);
  }
});

async function renderApp(path) {
  const stream = await renderToReadableStream(createElement(MemoryRouter, { initialEntries: [path] }, createElement(App)));
  await stream.allReady;
  // 只验证组件标记，不让 React 流式传输脚本里的字符串被误当成 HTML 控件。
  return (await new Response(stream).text()).replace(/<script\b[^]*?<\/script>/g, "").replaceAll("<!-- -->", "");
}

test("工具栏结果有图标与文字，不再使用遮罩或关闭按钮", () => {
  for (const passed of [true, false]) {
    const html = renderToStaticMarkup(createElement(PracticeResult, { passed }));
    assert.doesNotMatch(html, /<button|trainer-result|关闭练习结果/);
    assert.match(html, /<svg[^>]*aria-hidden="true"[^>]*focusable="false"/);
    assert.match(withoutSvg(html), new RegExp(`data-passed="${passed}">${passed ? "本次通过" : "本次未通过"}`));
  }
});

test("未判定时保留空结果区域，听写完成显示全部通过", () => {
  const empty = renderToStaticMarkup(createElement(PracticeResult, { passed: null }));
  assert.match(empty, /role="status"/);
  assert.doesNotMatch(empty, /<svg|data-passed|通过/);
  const complete = renderToStaticMarkup(createElement(PracticeResult, { passed: true, complete: true }));
  assert.match(complete, /全部通过/);
  assert.doesNotMatch(complete, /本次通过/);
});

test("谱面仅保留倒数遮罩，听写小节反馈保持原位", () => {
  for (const countdown of [4, 3, 2, 1]) {
    const html = renderToStaticMarkup(createElement(PracticeCue, { countdown }));
    assert.match(html, new RegExp(`aria-label="预备拍：${countdown}"`));
    assert.doesNotMatch(html, /关闭练习结果/);
  }
  const cue = createElement(PracticeCue, { countdown: 3 });
  const html = renderToStaticMarkup(createElement(RhythmDraftScore, {
    measures: [[]], timeSignature: { beats: 4, beatType: 4 },
    measureFeedback: ["correct"], overlay: cue,
  }));
  assert.match(html, /draft-measure-feedback[^]*data-verdict="correct"/);
  assert.match(html, /<\/div><\/div><\/div><div class="rhythm-score-overlay">/);
  assert.match(html, /aria-label="预备拍：3"/);
  assert.doesNotMatch(html, /关闭练习结果|trainer-result/);
});

test("听写小节反馈与导航同步，未验证或清除后不显示结果", () => {
  const render = (measureFeedback) => renderToStaticMarkup(createElement(RhythmDraftScore, {
    measures: [[], [], []], timeSignature: { beats: 4, beatType: 4 }, selectedMeasureIndex: 1, measureFeedback,
  }));
  const html = render(["incorrect", "correct", "unchecked"]);
  assert.match(html, /aria-label="跳到小节 1，有错误"/);
  assert.match(html, /aria-label="跳到小节 2，正确" aria-pressed="true"/);
  assert.match(html, /aria-label="跳到小节 3"/);
  assert.equal((html.match(/class="draft-navigation-verdict"/g) ?? []).length, 2);
  assert.equal((html.match(/class="draft-measure-feedback"/g) ?? []).length, 2);
  const cleared = render(["unchecked", "correct", "unchecked"]);
  assert.doesNotMatch(cleared, /有错误|小节 1 验证结果/);
  assert.doesNotMatch(render(undefined), /data-verdict|draft-measure-feedback/);
});

test("首页检查配置期间隐藏聊天控件，传统入口仅保留在导航", async () => {
  const html = await renderApp("/");
  assert.match(html, /<title>首页 · 节奏训练<\/title>/);
  assert.doesNotMatch(html, /aria-label="练习入口"/);
  assert.doesNotMatch(html, /home-rhythm-mark|home-intro|<h1>节奏训练<\/h1>/);
  assert.match(html, /<svg[^>]*class="brand-mark"[^>]*aria-hidden="true"[^>]*focusable="false"/);
  assert.match(withoutSvg(html), /class="brand"[^>]*>节奏训练/);
  assert.match(html, /aria-label="正在加载对话"/);
  assert.doesNotMatch(html, /正在检查助手配置|今天想练什么节奏/);
  assert.doesNotMatch(html, /生成击拍练习/);
  assert.doesNotMatch(html, /生成节奏听写/);
  assert.ok(html.includes('href="/practice"'));
  assert.doesNotMatch(html, /href="\/(random|custom)"/);
  assert.match(withoutSvg(html), /aria-current="page"[^>]*><span>助手/);
  assert.doesNotMatch(html, /topic-section|击拍训练区|节奏听写区/);
});

test("随机工作区保留模式切换并可返回练习入口", async () => {
  const html = await renderApp("/random/tapping");
  assert.match(html, /aria-label="训练方式"/);
  assert.match(html, /<h1[^>]*>随机练习<\/h1>/);
  assert.match(html, /节奏听写/);
  assert.doesNotMatch(html, /几何游戏|选择训练方式/);
});

test("预设列表与详情都在 preset 下，旧 practice 地址不再兼容", async () => {
  const list = await renderApp("/preset");
  assert.match(list, /<h1[^>]*>预设练习<\/h1>/);
  assert.match(list, /href="\/preset\/basic-values-01"/);
  assert.doesNotMatch(list, /href="\/practice\//);
  const detail = await renderApp("/preset/basic-values-01");
  assert.match(withoutSvg(detail), /href="\/preset"[^>]*>预设练习/);
  assert.match(detail, /击拍训练区/);
  const missing = await renderApp("/preset/nonexistent");
  assert.match(missing, /未找到该练习/);
  assert.match(missing, /返回预设练习/);
  const old = await renderApp("/practice/basic-values-01");
  assert.match(old, /未找到该页面/);
  assert.match(old, /返回首页/);
  assert.doesNotMatch(old, /击拍训练区/);
});

test("三个子页面保留原有布局并能返回练习入口", async () => {
  for (const path of ["/preset", "/random/tapping", "/custom/tapping"]) {
    const html = await renderApp(path);
    assert.doesNotMatch(html, /aria-label="练习来源"/);
    assert.match(html, /href="\/practice"[^>]*>[^]*?返回练习/);
    assert.match(withoutSvg(html), /href="\/"[^>]*><span>节奏助手/);
    if (path !== "/custom/tapping") {
      assert.match(html, /击拍练习/);
      assert.match(html, /节奏听写/);
    }
    if (path === "/preset") {
      assert.equal((html.match(/aria-label="训练方式"/g) ?? []).length, 1);
      assert.match(html, /class="preset-question-heading"[^]*?aria-label="训练方式"[^]*?<\/header>\s*<section id="preset-question-list"/);
      assert.match(html, /aria-label="练习主题"/);
      assert.match(html, /<select/);
      assert.doesNotMatch(html, /几何游戏|未开放|href="\/preset\/eighths-01"/);
    }
  }
  assert.match(withoutSvg(await renderApp("/login")), /href="\/"[^>]*><span>节奏助手/);
});

test("主导航仅有三类内容及辅助入口，练习详情仍归练习，移动菜单默认关闭", async () => {
  for (const path of ["/", "/preset", "/preset/basic-values-01", "/random/tapping", "/custom/dictation", "/records"]) {
    const html = await renderApp(path);
    const sidebar = html.match(/<aside class="site-sidebar[\s\S]*?<\/aside>/)?.[0];
    assert.ok(sidebar);
    assert.equal((sidebar.match(/<a /g) ?? []).length, 6);
    for (const label of ["节奏助手", "练习", "节奏游戏", "设置", "关于"]) assert.ok(sidebar.includes(`aria-label="${label}"`));
    assert.doesNotMatch(sidebar, /<span>(预设|随机|自定义|记录)<\/span>/);
    if (path !== "/") assert.match(sidebar, /aria-current="location"[^>]*aria-label="练习"/);
    assert.match(html, /aria-label="打开导航菜单" aria-expanded="false" aria-controls="site-menu"/);
  }
});

test("桌面与移动端均使用统一的练习入口", () => {
  const html = renderToStaticMarkup(createElement(MemoryRouter, { initialEntries: ["/random/tapping"] }, createElement(SiteNavigation)));
  const sidebar = html.match(/<aside[^]*?<\/aside>/)[0];
  assert.match(sidebar, /aria-current="location"[^>]*title="练习"/);
  const drawer = withoutSvg(html.match(/<dialog[^]*?<\/dialog>/)[0]);
  assert.match(drawer, /<span>练习<\/span>/);
  assert.doesNotMatch(drawer, /<span>(预设练习|随机练习|自定义练习)<\/span>/);
});

test("设计系统覆盖公共页头、首页、预设列表与击拍页，其他主体不受影响", async () => {
  const home = await renderApp("/");
  assert.match(home, /aria-label="正在加载对话"/);
  assert.match(home, /<form hidden="" class="assistant-composer"/);
  assert.doesNotMatch(home, /aria-label="练习入口"/);
  assert.equal((home.match(/id="assistant-input"/g) ?? []).length, 1);
  assert.match(await renderApp("/preset"), /class="design-system preset-library"/);
  const tapping = await renderApp("/preset/basic-values-01");
  assert.doesNotMatch(tapping, /random-toolbar-actions|random-settings-drawer/);
  assert.doesNotMatch(await renderApp("/preset/dictation-basic-values-01"), /random-toolbar-actions|random-settings-drawer/);
  assert.match(tapping, /class="design-system practice-page"/);
  assert.doesNotMatch(tapping, /trainer-feedback|rhythm-score-overlay/);
  assert.match(tapping, /data-action="start"/);
  assert.match(tapping, /data-action="listen"/);
  assert.match(await renderApp("/random/tapping"), /class="random-page"/);
  for (const mode of ["tapping", "dictation"]) {
    const html = await renderApp(`/random/${mode}`);
    assert.match(html, /class="design-system random-generation"/);
    assert.match(html, /class="practice-settings design-system"/);
    if (mode === "tapping") assert.match(html, /rhythm-trainer design-system/);
    else assert.match(html, /<section aria-label="节奏听写区">/);
  }
  for (const path of ["/preset/dictation-basic-values-01", "/random/dictation"]) {
    const html = await renderApp(path);
    assert.match(html, /class="rhythm-dictation design-system"/);
    assert.doesNotMatch(html, /data-verdict=|rhythm-playback-status|dictation-completion/);
    assert.match(html, /data-action="play" data-source="question"/);
  }
  const customIndex = await renderPage("/custom/tapping", "/custom/:mode");
  assert.match(customIndex, /class="design-system practice-page custom-library"/);
  assert.doesNotMatch(customIndex, /href="\/custom\/geometry"/);
  for (const path of ["/settings"]) {
    const html = await renderApp(path);
    assert.match(html, /class="site-sidebar design-system"/);
    assert.match(html, /class="design-system settings-page"/);
  }
});

test("关于页仅提供仓库与邮箱，导航保留独立折叠控制", async () => {
  const html = await renderApp("/about");
  assert.match(html, /关于 · 节奏训练/);
  assert.match(html, /aria-current="page" href="\/about"/);
  assert.match(html, /href="https:\/\/github.com\/Emmet-Ray\/a-rhythm-trainer" target="_blank" rel="noopener noreferrer"/);
  assert.match(html, /class="site-sidebar-heading"/);
  assert.match(html, /href="mailto:mengtaoli@bupt.edu.cn"/);
  assert.doesNotMatch(html, /about-description|逐步建立节奏感/);
  assert.ok(html.indexOf('class="site-sidebar-toggle"') < html.indexOf('class="site-navigation"'));
});

test("404 状态页提供与错误类型对应的主要返回入口", async () => {
  for (const path of ["/missing", "/preset/missing"]) {
    const html = await renderApp(path);
    assert.match(html, /class="design-system not-found" aria-labelledby="not-found-heading"/);
    assert.match(html, /id="not-found-heading"/);
    assert.match(html, /class="not-found-code">404/);
    assert.ok(html.includes(`class="not-found-action" href="${path === "/missing" ? "/" : "/preset"}"`));
    assert.match(html, /未找到/);
  }
});

test("设置页不要求登录，明暗模式、配色与游戏双球外观独立选择", async () => {
  const html = await renderApp("/settings?category=appearance");
  assert.match(html, /class="design-system settings-page"/);
  assert.match(html, /aria-current="page" href="\/settings\?category=appearance"/);
  for (const name of ["color-mode", "theme", "ball-mode"]) {
    assert.equal((html.match(new RegExp(`name="${name}"`, "g")) ?? []).length, 3);
  }
  for (const label of ["游戏双球外观", "跟随关卡", "经典", "高对比度"]) assert.ok(html.includes(label));
  for (const label of ["明暗模式", "配色主题", "跟随系统", "浅色", "深色"]) assert.ok(html.includes(label));
  assert.match(html, /紫色/);
  assert.match(html, /蓝色/);
  assert.match(html, /青绿色/);
  assert.match(html, /恢复默认/);
  assert.doesNotMatch(html, /settings-unavailable/);
  assert.doesNotMatch(html, /请登录后/);
});

test("设置页提供四个分类，默认展示外观且没有账号入口", async () => {
  const html = await renderApp("/settings");
  for (const [id, title] of [
    ["appearance", "外观"], ["local-data", "本地数据"],
    ["sound", "声音"], ["tapping-precision", "击拍精度"],
  ]) {
    const badge = "";
    assert.match(withoutSvg(html), new RegExp(`<button[^>]*aria-pressed="${id === "appearance"}"[^>]*>${title}${badge}</button>`));
  }
  for (const id of ["local-data", "sound", "tapping-precision"]) {
    assert.doesNotMatch(html, new RegExp(`id="${id}-heading"`));
  }
  assert.match(html, /aria-label="设置分类"/);
  assert.match(html, /<h2 id="appearance-heading">外观<\/h2>/);
});


test("设置分类图标保留文字名称且不参与朗读", async () => {
  const cases = [
    [await renderApp("/settings?category=appearance"), ["外观", "本地数据", "声音", "击拍精度"]],
  ];
  for (const [html, labels] of cases) {
    for (const label of labels) {
      const button = (html.match(/<button\b[^]*?<\/button>/g) ?? []).find(item => withoutSvg(item).replace(/<[^>]*>/g, "").trim() === label);
      assert.ok(button, label);
      assert.match(button, /<svg[^>]*aria-hidden="true"[^>]*focusable="false"/);
    }
  }
});


async function renderPage(path, route, auth = { state: { status: "guest" }, busy: false }, visits = null, state = null) {
  const stream = await renderToReadableStream(createElement(VisitsContext, { value: visits }, createElement(MemoryRouter, { initialEntries: [{ pathname: path, key: "test-visit", state }] },
    createElement(Routes, null,
      createElement(Route, { path: route, element: createElement(CustomPracticePage) }),
    ),
  )));
  await stream.allReady;
  return new Response(stream).text();
}

test("工作区恢复听写答案、验证及设置但不恢复结果遮罩，题目来源隔离", () => {
  const visits = new PageVisits();
  const exercise = { timeSignature: { beats: 4, beatType: 4 }, measures: [{ elements: [{ kind: "note", noteValue: "whole" }] }] };
  const scope = "custom:dictation:item";
  visits.write("session", `practice:${scope}:settings`, { bpm: 97, metronomeEnabled: false });
  visits.write("session", `practice:${scope}:dictation`, {
    binding: dictationBinding(1, exercise),
    state: { answerMeasures: [exercise.measures[0].elements], selectedMeasureIndex: 0, playbackScope: "measure", measureVerdicts: ["correct"] },
  });
  function render(recoveryScope = scope, exerciseKey = 1) {
    return renderToStaticMarkup(createElement(VisitsContext, { value: visits },
      createElement(MemoryRouter, { initialEntries: [{ pathname: "/practice", key: "session" }] },
        createElement(PracticeWorkspace, { exercise, mode: "dictation", exerciseKey, recoveryScope }))));
  }
  const html = render();
  assert.match(html, /value="97"/);
  assert.match(html, /aria-label="节拍器" aria-pressed="false"/);
  assert.match(html, /type="checkbox" checked=""/);
  assert.match(html, /小节 1 验证结果/);
  assert.doesNotMatch(html, /关闭练习结果|预备拍：|停止题目|停止答案/);
  assert.doesNotMatch(render(scope, 2), /小节 1 验证结果/);
  const other = render("custom:dictation:other");
  assert.doesNotMatch(other, /小节 1 验证结果/);
  assert.match(other, /value="60"/);
});

test("原访问恢复草稿内容和生效设置，模式不同不载入，清除后回到空草稿", async () => {
  const visits = new PageVisits();
  const draft = {
    name: "本地草稿", timeSignature: { beats: 4, beatType: 4 },
    measures: [[], [], [{ kind: "note", noteValue: "half" }]],
    selectedMeasureIndex: 2,
    settings: { bpm: 93, metronomeEnabled: false },
  };
  const field = "editor:new:tapping:exercise:draft";
  visits.write("test-visit", "practice:new:tapping:exercise:settings", draft.settings);
  visits.write("test-visit", field, draft);
  const auth = { state: { status: "authenticated", user: { id: 1 } }, busy: false };
  const html = await renderPage("/custom/tapping/new", "/custom/:mode/new", auth, visits);
  assert.match(html, /value="本地草稿"/);
  assert.match(html, /aria-label="跳到小节 3"/);
  assert.match(html, /aria-label="跳到小节 3" aria-pressed="true"/);
  assert.match(html, /aria-label="节拍器" aria-pressed="false"/);
  assert.match(html, /value="93"/);
  assert.doesNotMatch(html, /预备拍：|>停止<|正在保存/);
  const otherMode = await renderPage("/custom/dictation/new", "/custom/:mode/new", auth, visits);
  assert.doesNotMatch(otherMode, /本地草稿/);
  visits.forget("test-visit", field, draft);
  const cleared = await renderPage("/custom/tapping/new", "/custom/:mode/new", auth, visits);
  assert.doesNotMatch(cleared, /本地草稿/);
  assert.match(cleared, /aria-label="跳到小节 2"/);
  assert.doesNotMatch(cleared, /aria-label="跳到小节 3"/);
});

function mockSavedExercises(t, raw) {
  const previous = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  Object.defineProperty(globalThis, "localStorage", { configurable: true, value: { getItem: () => raw } });
  t.after(() => previous ? Object.defineProperty(globalThis, "localStorage", previous) : delete globalThis.localStorage);
}

const savedQuestions = ["tapping", "dictation"].map((mode) => ({
  id: `saved-${mode}`, name: `${mode}题目`, mode,
  exercise: { timeSignature: { beats: 4, beatType: 4 }, measures: [
    { elements: [{ kind: "note", noteValue: "whole" }] },
  ] },
}));


test("历史保存标记不再产生常驻提示或高亮，返回列表不重播创建通知", async (t) => {
  mockSavedExercises(t, JSON.stringify({ version: 1, exercises: savedQuestions }));
  for (const mode of ["tapping", "dictation"]) {
    const html = await renderPage(`/custom/${mode}`, "/custom/:mode", undefined, null, { savedExerciseId: `saved-${mode}` });
    assert.doesNotMatch(html, /data-just-saved|custom-saved-notice|>已保存</);
    const returned = await renderPage(`/custom/${mode}`, "/custom/:mode", undefined, null, { createdExercise: true });
    assert.doesNotMatch(returned, /练习已创建/);
    const stale = await renderPage(`/custom/${mode}`, "/custom/:mode", undefined, null, { savedExerciseId: "missing" });
    assert.doesNotMatch(stale, /data-just-saved|custom-saved-notice/);
  }
});

test("实例列表等待远程响应，不读取本地题库", async (t) => {
  mockSavedExercises(t, JSON.stringify({ version: 1, exercises: savedQuestions }));
  const html = await renderPage("/custom/tapping", "/custom/:mode", { state: { status: "authenticated", user: { id: 1 } }, busy: false });
  assert.match(html, /data-navigation-pending/);
  assert.doesNotMatch(html, /正在读取练习/);
  assert.doesNotMatch(html, /saved-tapping|暂无题目/);
});


test("公共练习设置可从已生效快照初始化，不自动触发变化或播放", () => {
  let changes = 0;
  const html = renderToStaticMarkup(createElement(PracticeSettings, {
    initialValue: { bpm: 112, metronomeEnabled: false },
    onChange() { changes++; },
    children: value => createElement("output", null, JSON.stringify(value)),
  }));
  assert.match(html, /value="112"/);
  assert.match(html, /aria-label="节拍器" aria-pressed="false"/);
  assert.equal(changes, 0);
});


test("自定义题库提供模式切换和新建入口", async () => {
  const html = await renderPage("/custom/tapping", "/custom/:mode");
  assert.match(html, /<h1[^>]*>自定义练习<\/h1>/);
  assert.match(html, /aria-label="训练方式"/);
  assert.match(html, /节奏听写/);
  assert.match(html, /href="\/custom\/tapping\/new"/);
  assert.doesNotMatch(html, /class="practice-return"|选择训练方式|几何游戏/);
});


test("未知模式和未开放的几何模式不回退到默认编辑器", async () => {
  for (const mode of ["unknown", "geometry"]) {
    const html = await renderPage(`/custom/${mode}/new`, "/custom/:mode/new");
    assert.match(html, /未找到/);
    assert.doesNotMatch(html, /编辑自定义练习/);
  }
});

test("听写与自定义新建页共用编辑器自身样式", async () => {
  const dictation = await renderApp("/preset/dictation-basic-values-01");
  const custom = await renderPage("/custom/tapping/new", "/custom/:mode/new");
  for (const html of [dictation, custom]) {
    assert.match(html, /class="rhythm-editor design-system"/);
    assert.match(html, /aria-label="小节导航"/);
  }
});

test("新建草稿默认两节、空名称、4/4，提供公共设置但全空草稿不可试听", async () => {
  const html = await renderPage("/custom/tapping/new", "/custom/:mode/new");
  assert.match(html, /class="design-system practice-page custom-create"/);
  assert.match(html, /class="rhythm-playback design-system"/);
  assert.match(html, /aria-label="跳到小节 2"/);
  assert.match(html, /aria-label="跳到小节 1"/);
  assert.match(html, /aria-label="跳到小节 2"/);
  assert.match(html, /value=""/);
  assert.doesNotMatch(html, /custom-time-signature|class="eyebrow"/);
  assert.ok(html.indexOf('class="custom-save-button"') < html.indexOf('class="practice-body"'));
  assert.ok(html.indexOf('aria-label="小节数量"') < html.indexOf('aria-label="练习设置"'));
  assert.match(html, /practice-layout--training/);
  assert.doesNotMatch(html, /practice-layout--sidebar/);
  assert.match(html, /<header[^]*?aria-label="练习名称"[^]*?保存练习[^]*?<\/header>/);
  assert.doesNotMatch(html, /class="custom-draft-notice"/);
  assert.match(html, /添加休止符/);
  assert.match(html, /保存练习/);
  assert.match(html, /aria-label="速度滑块"/);
  assert.doesNotMatch(html, /应用速度|未应用/);
  assert.match(html, /value="60"/);
  assert.match(html, /aria-label="节拍器" aria-pressed="true"/);
  assert.match(withoutSvg(html), /<button[^>]*disabled=""[^>]*>试听<\/button>/);
  assert.doesNotMatch(html, /验证当前小节|播放题目|播放我的答案|查看答案/);
  assert.doesNotMatch(html, /rhythm-playback-status/);
  assert.doesNotMatch(html, /practice-layout--stacked/);
});

test("公共速度控件提供整数滑块与数值输入，不再要求点击应用", () => {
  const html = renderToStaticMarkup(createElement(PracticeSettings, { children: () => null }));
  assert.match(html, /type="range" min="40" max="240" step="1" aria-label="速度滑块" aria-valuetext="60 BPM"/);
  assert.match(html, /type="number" min="40" max="240" step="1"/);
  assert.match(html, /aria-hidden="true" title="慢"><svg[^>]*focusable="false"/);
  assert.match(html, /aria-hidden="true" title="快"><svg[^>]*focusable="false"/);
  assert.doesNotMatch(html, /🐢|🐇/);
  assert.match(html, /class="tempo-value">.*?<input[^>]*aria-label="速度 BPM"[^>]*\/><label[^>]*class="unit">BPM<\/label>.*?<\/div>/);
  assert.equal((html.match(/>BPM<\/label>/g) ?? []).length, 1);
  assert.doesNotMatch(html, />速度\s/);
  assert.doesNotMatch(html, /应用速度|未应用|aria-invalid="true"/);
  assert.match(html, /<button[^>]*aria-label="节拍器" aria-pressed="true"/);
  assert.match(html, /class="metronome-pendulum" transform="rotate\(0 40 76\)"/);
  assert.doesNotMatch(html, /metronome-toggle|type="checkbox"/);
});

test("预设与随机击拍都有题目，顶部控制区将播放和设置放在谱面之前", async () => {
  for (const path of ["/preset/basic-values-01", "/random/tapping"]) {
    const html = await renderApp(path);
    assert.match(html, /practice-layout--training/);
    const actions = html.indexOf('class="trainer-actions"');
    const score = html.indexOf('aria-label="节奏乐谱"');
    assert.ok(actions >= 0 && actions < score);
    assert.doesNotMatch(html, /trainer-feedback|试听中|试听结束|trainer-result|trainer-countdown/);
    const toolbar = html.indexOf('class="practice-toolbar"');
    const body = html.indexOf('class="practice-body"');
    assert.ok(toolbar < actions && actions < body);
    assert.doesNotMatch(html, /keyboard-hint|键敲击/);
    assert.ok(html.indexOf('aria-label="练习设置"') < body);
    assert.equal((html.match(/aria-label="速度 BPM"/g) ?? []).length, 1);
    assert.equal((html.match(/aria-label="节拍器"/g) ?? []).length, 1);
  }
  for (const path of ["/preset/dictation-basic-values-01", "/random/dictation"]) {
    const html = await renderApp(path);
    assert.match(html, /practice-layout--training/);
    assert.doesNotMatch(html, /practice-layout--stacked/);
    const body = html.indexOf('class="practice-body"');
    assert.ok(html.indexOf('aria-label="播放范围"') < body);
    assert.match(html, /class="practice-scope-toggle"><input type="checkbox"/);
    assert.match(html, /仅播放当前小节/);
    assert.doesNotMatch(html, /dictation-scope-options|class="practice-scope-toggle"><input[^>]*checked/);
    assert.doesNotMatch(html, /class="practice-scope-toggle"><input[^>]*disabled/);
    assert.ok(html.indexOf('data-source="question"') < body);
    assert.ok(html.indexOf('aria-label="练习设置"') < body);
    assert.equal((html.match(/aria-label="速度 BPM"/g) ?? []).length, 1);
  }
});

test("练习设置在谱面之前且只渲染一份，窄屏不靠视觉重排改变键盘顺序", async () => {
  for (const path of ["/preset/basic-values-01", "/preset/dictation-basic-values-01", "/random/tapping", "/random/dictation", "/custom/tapping/new", "/custom/dictation/new"]) {
    const html = path.startsWith("/custom/")
      ? await renderPage(path, "/custom/:mode/new")
      : await renderApp(path);
    const settings = html.indexOf('aria-label="练习设置"');
    const content = html.indexOf('class="practice-content"');
    assert.ok(settings >= 0 && settings < content, path);
    assert.equal((html.match(/aria-label="速度 BPM"/g) ?? []).length, 1, path);
  }
});

test("记录谱面可以隐藏小节导航，不改变练习页默认导航", () => {
  const props = { measures: [[{ kind: "note", noteValue: "whole" }]], timeSignature: { beats: 4, beatType: 4 } };
  const preview = renderToStaticMarkup(createElement(RhythmDraftScore, { ...props, showNavigation: false }));
  assert.doesNotMatch(preview, /小节导航|跳到小节|选择小节/);
  assert.match(preview, /节奏谱面，可左右滚动/);
  assert.match(renderToStaticMarkup(createElement(RhythmDraftScore, props)), /小节导航/);
});

test("谱面临时提示位于滚动内容之外，省略提示时不渲染浮层", () => {
  const exercise = { timeSignature: { beats: 4, beatType: 4 }, measures: [
    { elements: [{ kind: "note", noteValue: "whole" }] },
  ] };
  const props = { exercise, timeline: createExerciseTimeline(exercise, 60, 4, { perfectMs: 50, hitMs: 150 }),
    activeEventIndex: null, timingEvents: [], playback: null };
  const plain = renderToStaticMarkup(createElement(RhythmScore, props));
  assert.doesNotMatch(plain, /rhythm-score-overlay/);
  const html = renderToStaticMarkup(createElement(RhythmScore, { ...props,
    overlay: createElement("span", null, "临时提示"),
  }));
  assert.match(html, /aria-label="节奏乐谱"[^>]*><div class="rhythm-score-content"><div><\/div><\/div><\/div><div class="rhythm-score-overlay"><span>临时提示<\/span><\/div><\/div>/);
  assert.match(html, /class="rhythm-score-stage"/);
});

test("公共设置提供一致默认值，多实例的标签和输入 ID 不冲突", () => {
  const received = [];
  const settings = () => createElement(PracticeSettings, null, (value) => {
    received.push(value);
    return null;
  });
  const html = renderToStaticMarkup(createElement("div", null, settings(), settings()));
  assert.deepEqual(received, [
    { bpm: 60, metronomeEnabled: true },
    { bpm: 60, metronomeEnabled: true },
  ]);
  const ids = [...html.matchAll(/ id="([^"]+)"/g)].map((match) => match[1]);
  assert.equal(ids.length, 2);
  assert.equal(new Set(ids).size, 2);
  for (const id of ids) assert.ok(html.includes(`for="${id}"`));
});

test("共用播放器禁止全空草稿，允许纯休止符和欠拍草稿，不自行加入听写按钮", () => {
  for (const [measures, disabled] of [
    [[], true], [[[], []], true],
    [[[{ kind: "rest", noteValue: "quarter" }]], false],
    [[[{ kind: "note", noteValue: "eighth" }], []], false],
  ]) {
    const html = renderToStaticMarkup(createElement(RhythmPlayback, {
      options: [{ id: "draft", label: "试听", stopLabel: "停止", measures }],
      bpm: 60,
      timeSignature: { beats: 4, beatType: 4 },
    }));
    assert.equal(html.includes('disabled=""'), disabled);
    assert.equal((html.match(/<button\b/g) ?? []).length, 1);
    assert.doesNotMatch(html, /播放题目|播放我的答案/);
  }
});

test("新建练习无需身份检查，两种模式均提供保存入口", async () => {
  for (const mode of ["tapping", "dictation"]) {
    const html = await renderPage(`/custom/${mode}/new`, "/custom/:mode/new");
    assert.match(html, /保存练习/);
    assert.doesNotMatch(html, /登录|验证码|正在确认/);
  }
});

function withQueryClient(element) { return createElement(QueryClientProvider, { client: new QueryClient({ defaultOptions: { queries: { retry: false } } }) }, element); }
function renderToStaticMarkup(element) { return renderStatic(withQueryClient(element)); }
function renderToReadableStream(element, options) { return renderStream(withQueryClient(element), options); }

test("练习入口提供四个独立目的地", async () => {
 const html = await renderApp("/practice");
 assert.match(html, /<h1>练习<\/h1>/);
 for (const path of ["preset", "random", "custom", "records"]) assert.ok(html.includes(`href="/${path}"`));
});

test("练习栏目高亮覆盖子页面，且不会匹配相似路径", () => {
  const childPaths = ["/preset", "/preset/q", "/random/dictation", "/custom/tapping/new", "/records", "/ai/tapping/id", "/ai/dictation/id"];
  const otherPaths = ["/", "/game", "/customize", "/settings", "/records-extra", "/practice/unknown", "/ai/other/id"];
  for (const path of ["/practice", ...childPaths, ...otherPaths]) {
    const html = renderToStaticMarkup(createElement(MemoryRouter, { initialEntries: [path] }, createElement(SiteNavigation)));
    const sidebar = html.match(/<aside[^]*?<\/aside>/)[0];
    const link = sidebar.match(/<a[^>]*aria-label="练习"[^>]*>/)[0];
    assert.match(link, /href="\/practice"/);
    if (path === "/practice") assert.match(link, /aria-current="page"/);
    else if (childPaths.includes(path)) assert.match(link, /aria-current="location"/);
    else assert.doesNotMatch(link, /aria-current/);
  }
});
