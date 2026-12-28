// 临时后端的模拟模型会在回复中复述首个问题。拦截剪贴板，避免覆盖本机内容。
async page => {
  const check = (value, message) => { if (!value) throw Error(message); };
  await page.setViewportSize({ width: 390, height: 680 });
  await page.goto(new URL("/", page.url()).href);
  const input = page.getByRole("textbox", { name: "消息" });
  const log = page.getByRole("log");
  const question = log.getByRole("group", { name: "你", exact: true });
  const reply = log.getByRole("group", { name: "节奏助手", exact: true });
  const copy = area => area.getByRole("button", { name: "复制消息" });
  const text = [
    "**切分音**", "", "## 先数拍", "1. 速度设为 `60 BPM`", "2. 先慢练两遍", "",
    "| 拍子 | 第 1 拍 | 第 2 拍 | 第 3 拍 | 第 4 拍 |", "|---|---|---|---|---|", "|击拍|拍|停|拍|拍|", "",
    "> 保持匀速", "", "```", "1 和 2 和 3 和 4 和 ".repeat(10), "```", "",
    "[练习说明](https://example.org/) [无效链接](javascript:void(0))",
    "![谱例](https://example.org/score.png) <img src='/unexpected-image'>",
  ].join("\n");
  await page.evaluate(() => {
    Object.defineProperty(navigator, "clipboard", { value: { writeText: async value => { window.copied = value; } } });
  });
  await input.fill(text);
  await input.press("Enter");
  await page.waitForURL("**/chat/*", { timeout: 5000 });
  await reply.getByRole("table").waitFor({ timeout: 5000 });
  check((await question.locator("p").textContent()) === text, "用户提问按原文显示");
  check(await reply.locator("strong").innerText() === "切分音" && await reply.getByRole("listitem").count() === 2, "加粗和列表");
  check(await reply.getByRole("link").count() === 1 && await reply.getByRole("link", { name: "练习说明" }).getAttribute("target") === "_blank", "限制链接并在新标签页打开");
  check(!await log.locator("img").count(), "不嵌入图片和原始 HTML");
  check(await log.evaluate(el => el.scrollWidth <= el.clientWidth), "长代码不撑宽消息区");
  check(await reply.getByRole("table").evaluate(el => el.offsetWidth <= el.parentElement.clientWidth), "手机上完整显示四拍表格");
  await copy(reply).click();
  await reply.getByText("已复制").waitFor({ timeout: 2000 });
  check(await page.evaluate(() => window.copied) === "第一个问题是" + text, "复制保留原始 Markdown");
  await page.evaluate(() => { navigator.clipboard.writeText = async () => { throw Error("denied"); }; });
  await copy(reply).click();
  await reply.getByText("复制失败，请手动复制").waitFor({ timeout: 2000 });
  check(await log.evaluate(el => el.scrollWidth <= el.clientWidth), "窄屏下回复时间与复制反馈不撑宽消息区");
  await log.evaluate(el => { el.scrollTop = 0; });
  const latest = page.getByRole("button", { name: "回到最新消息" });
  await latest.waitFor({ timeout: 2000 });
  await copy(question).click();
  await question.getByText("复制失败，请手动复制").waitFor({ timeout: 2000 });
  await latest.click();
  await page.waitForFunction(() => {
    const el = document.querySelector('[role="log"]');
    return el.scrollHeight - el.scrollTop - el.clientHeight < 2;
  }, undefined, { timeout: 2000 });
  await page.reload();
  await reply.getByRole("table").waitFor({ timeout: 5000 });

  // 暂停在未闭合的加粗标记处，用户翻回上一轮后继续推送。
  await page.evaluate(() => {
    const request = window.fetch;
    window.fetch = (url, init) => {
      if (!String(url).endsWith("/api/assistant/chat")) return request(url, init);
      const body = new ReadableStream({
        start(controller) {
          const send = part => controller.enqueue(new TextEncoder().encode("data: " + JSON.stringify(part) + "\n\n"));
          init.signal.addEventListener("abort", () => controller.error(init.signal.reason));
          send({ type: "start" });
          send({ type: "text-start", id: "1" });
          send({ type: "text-delta", id: "1", delta: "**慢练" });
          window.continueReply = () => send({ type: "text-delta", id: "1", delta: "**\n\n" + "先打稳定的四拍。\n\n".repeat(20) });
        },
      });
      return Promise.resolve(new Response(body, { headers: { "Content-Type": "text/event-stream" } }));
    };
  });
  await input.fill("再讲讲");
  await input.press("Enter");
  await reply.last().locator("strong", { hasText: "慢练" }).waitFor({ timeout: 4000 });
  check(!await copy(reply.last()).count(), "流式回复尚未结束时不复制半段文字");
  await log.evaluate(el => { el.scrollTop = 0; });
  await latest.waitFor({ timeout: 2000 });
  await page.evaluate(() => window.continueReply());
  await reply.last().getByText("先打稳定的四拍。").last().waitFor({ timeout: 3000 });
  check(await log.evaluate(el => el.scrollTop === 0), "新内容不打断向上翻阅");
  await page.getByRole("button", { name: "停止生成" }).click();
  await log.getByText("已停止生成").waitFor({ timeout: 3000 });
  return "消息排版、链接与图片限制、窄屏表格、复制、回到最新消息及历史恢复通过";
}
