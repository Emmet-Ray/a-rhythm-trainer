// 临时后端使用 tests.test_chat:create_chat_app。逐段放行真实 Adapter 事件，避免依赖模拟模型的响应速度。
async page => {
  const check = (value, message) => { if (!value) throw Error(message); };
  await page.setViewportSize({ width: 1280, height: 800 });
  const input = page.getByRole("textbox", { name: "消息" });
  const log = page.getByRole("log");
  const button = (name, area = page) => area.getByRole("button", { name, exact: true });
  await page.addInitScript(() => {
    const request = window.fetch;
    window.fetch = async (url, init) => {
      const response = await request(url, init);
      if (!response.url.endsWith("/api/assistant/chat")) return response;
      const frames = (await response.text()).split(/\r?\n\r?\n/).filter(Boolean);
      const body = new ReadableStream({
        start(controller) {
          init.signal.addEventListener("abort", () => controller.error(init.signal.reason));
          window.releaseChat = type => {
            while (frames.length) {
              const frame = frames.shift();
              controller.enqueue(new TextEncoder().encode(frame + "\n\n"));
              if (type && JSON.parse(frame.slice(6)).type === type) return;
            }
            controller.close();
          };
        },
      });
      return new Response(body, { headers: response.headers });
    };
  });
  await page.goto(new URL("/", page.url()).href);
  await input.waitFor();
  async function ask(text) {
    await page.evaluate(() => { window.releaseChat = null; });
    await input.fill(text);
    await input.press("Enter");
    await page.waitForFunction(() => !!window.releaseChat, undefined, { timeout: 5000 });
  }
  const release = type => page.evaluate(kind => window.releaseChat(kind), type);
  await ask("先出一道缺拍的题");
  await release("tool-input-delta");
  const placeholder = log.getByRole("status").filter({ hasText: "正在编写练习" });
  await placeholder.waitFor({ timeout: 3000 });
  const shell = await placeholder.elementHandle();
  const placeholderHeight = (await placeholder.boundingBox()).height;
  await release("tool-input-error");
  await log.getByText("正在调整练习…").waitFor({ timeout: 3000 });
  await release("tool-input-available");
  check(await shell.evaluate(el => el.isConnected), "校验重试保留占位");
  check(!await log.getByRole("article").count(), "校验后的参数仍不能代替工具结果");
  await release("tool-output-available");
  const card = log.getByRole("article", { name: "四分音符与休止符" });
  const start = button("开始击拍", card);
  await card.locator(".vf-notehead").first().waitFor({ timeout: 5000 });
  check(Math.abs((await card.boundingBox()).height - placeholderHeight) < 10, "占位为谱面预留空间");
  check(await start.isDisabled(), "保存前不能开始练习");
  await button("跳到小节 2", card).click();
  const preview = await card.elementHandle();
  await release("text-end");
  const reply = log.getByText("练习已准备好。", { exact: true });
  await reply.waitFor({ timeout: 3000 });
  const top = (await reply.boundingBox()).y;
  check(await start.isDisabled(), "说明文字结束不等于已保存");
  await release("data-conversation-saved");
  await page.waitForFunction(() => document.querySelector(".exercise-start:enabled"), undefined, { timeout: 2000 });
  await release();
  await page.waitForURL("**/chat/*", { timeout: 3000 });
  check(await preview.evaluate(el => el.isConnected), "首轮保存不重建预览卡片");
  check(await button("跳到小节 2", card).getAttribute("aria-pressed") === "true", "保存后保留预览小节");
  check(Math.abs((await reply.boundingBox()).y - top) < 2, "保存时说明文字不跳动");

  await ask("出题后模拟失败");
  await release("tool-output-available");
  await card.nth(1).waitFor({ timeout: 3000 });
  check(await start.first().isEnabled() && await start.nth(1).isDisabled(), "仅本轮预览禁用练习");
  await release();
  await log.getByRole("alert").waitFor({ timeout: 3000 });
  check(await card.count() === 1, "失败后移除未确认的预览");

  // 快速响应时，保存确认可能在 SDK 发布第一帧卡片之前到达。
  await ask("出一道击拍题");
  await release("data-conversation-saved");
  await page.waitForFunction(() => document.querySelectorAll(".exercise-start:enabled").length === 2,
    undefined, { timeout: 3000 });
  await release();
  await button("发送").waitFor();

  await ask("连续缺拍");
  await release("text-delta");
  await log.getByText("我生成的第 1 小节少了一拍。", { exact: true }).waitFor({ timeout: 3000 });
  await release();
  await log.getByText(/可以试试只练前两小节/).waitFor({ timeout: 3000 });
  await button("重新生成").waitFor({ timeout: 3000 });
  check(await card.count() === 2 && !await log.getByRole("alert").count(), "重试耗尽后显示校验说明，不生成错误卡片");
  await page.reload();
  await log.getByText(/可以试试只练前两小节/).waitFor({ timeout: 5000 });
  await card.nth(1).waitFor({ timeout: 5000 });
  check(await log.getByRole("article").count() === 2, "刷新后仅恢复成功的练习");
  check(!await log.getByText(/<system>|create_rhythm_exercise/).count(), "不展示内部工具变更提示");

  await page.setViewportSize({ width: 390, height: 844 });
  await ask("出一道听写题");
  await release("tool-output-available");
  const dictation = log.getByRole("article", { name: "节奏听写" });
  await dictation.waitFor({ timeout: 3000 });
  check(!await dictation.locator(".exercise-card-score").count(), "听写预览隐藏答案");
  check(await button("开始听写", dictation).isDisabled(), "未确认的听写不能开始");
  await button("停止生成").click();
  await log.getByText("已停止生成").waitFor({ timeout: 3000 });
  check(!await dictation.count() && await card.count() === 2, "停止只移除本轮预览");
  return "工具纠错、失败说明与历史恢复、提前预览、保存解锁、小节和布局稳定、失败及停止回收通过";
}
