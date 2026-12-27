import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import assert from "node:assert/strict";
import { after, test } from "node:test";
import { createServer } from "vite";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

const server = await createServer({ configFile: false, server: { middlewareMode: true, watch: null, ws: false }, optimizeDeps: { noDiscovery: true, include: [] } });
after(() => server.close());
const { Pagination } = await server.ssrLoadModule("/src/ui/Pagination.tsx");
const { recordAttemptsOptions } = await server.ssrLoadModule("/src/practice-records/practiceRecordStorage.ts");
const { RecordDetail } = await server.ssrLoadModule("/src/practice-records/RecordDetail.tsx");

test("单页不展示分页，首尾按钮禁用，中间页可双向切换", () => {
  const render = (total, page) => renderToStaticMarkup(createElement(Pagination, {
    page, pages: Math.ceil(total / 10), label: "记录分页", onChange() {},
  }));
  assert.equal(render(10, 1), "");
  assert.equal(render(0, 1), "");
  assert.match(render(23, 1), /<button type="button" disabled=""/);
  assert.match(render(23, 3), /<button type="button" disabled="">下一页/);
  assert.match(render(23, 2), /2 \/ 3/);
  assert.doesNotMatch(render(23, 2), /disabled/);
});

function renderDetail(mode, attempts, page, pageSize) {
  const client = new QueryClient();
  const record = { id: "record", title: "测试题", source: "preset", mode,
    attemptCount: 23, passedCount: 12, completedCount: 15 };
  client.setQueryData(recordAttemptsOptions(record.id, 1).queryKey, {
    record, attempts, page, pages: Math.ceil(23 / pageSize), pageSize, total: 23,
  });
  return renderToStaticMarkup(createElement(QueryClientProvider, { client },
    createElement(RecordDetail, { record, onClose() {} })));
}

test("听写按服务端页大小连续编号，页内最新优先，不修改查询缓存", () => {
  const attempts = [
    { id: "earlier", startedAt: "2026-09-22T00:00:00Z", completedAt: "2026-09-22T00:01:00Z", viewedAnswer: false, measures: [] },
    { id: "later", startedAt: "2026-09-23T00:00:00Z", completedAt: null, viewedAnswer: true, measures: [] },
  ];
  const html = renderDetail("dictation", attempts, 2, 2);
  assert.match(html, /共 23 次，完成 15 次/);
  assert.match(html, /查看序号 3 的小节明细/);
  assert.match(html, /查看序号 4 的小节明细/);
  assert.match(html, /未完成<\/td><td>已查看.*已完成<\/td><td>未查看/);
  assert.equal((html.match(/aria-expanded="false"/g) ?? []).length, 2);
  assert.equal(attempts[0].id, "earlier");
});

test("击拍详情只展示当前页，汇总来自全部尝试，支持关闭、预览和翻页", () => {
  const html = renderDetail("tapping", [{
    id: "tap", completedAt: "2026-09-22T00:00:00Z", bpm: 60,
    timingWindows: { perfectMs: 50, hitMs: 100 }, passed: true,
    hitCount: 4, targetCount: 4, missCount: 0, wrongTapCount: 0,
  }], 1, 10);
  assert.match(html, /共 23 次，通过 12 次/);
  assert.match(html, /scope="row">1<\/th>/);
  assert.doesNotMatch(html, /scope="row">2<\/th>|删除/);
  assert.match(html, /击拍练习明细/);
  assert.match(html, /关闭记录详情/);
  assert.match(html, /题目预览/);
  assert.match(html, /练习明细分页/);
});
