// 在临时后端上控制请求放行顺序，不依赖模型响应速度。
async page => {
  const check = (ok, message) => { if (!ok) throw Error(message); };
  const input = page.getByRole("textbox", { name: "消息" });
  const log = page.getByRole("log");
  const sidebar = page.locator(".conversation-sidebar");
  const link = name => sidebar.getByRole("link", { name, exact: true });
  const stop = page.getByRole("button", { name: "停止生成" });
  const preview = page.getByRole("img", { name: "待发送的谱图" });
  const model = page.getByRole("button", { name: /^对话模型/ });
  const codex = "openai-codex:gpt-5.4";
  const a = "切分音 " + Date.now();
  const b = "三连音 " + Date.now();
  const requests = [];
  const gates = new Map();
  await page.route("**/api/assistant/chat", async route => {
    const body = route.request().postDataJSON();
    requests.push(body);
    const question = body.messages[0].parts.find(part => part.type === "text")?.text;
    const gate = gates.get(question);
    if (gate) {
      gates.delete(question);
      await gate;
    }
    await route.continue();
  });
  async function ask(text) {
    const request = page.waitForRequest("**/api/assistant/chat");
    await input.fill(text);
    await input.press("Enter");
    await request;
  }
  async function hold(text) {
    let release;
    gates.set(text, new Promise(resolve => { release = resolve; }));
    await ask(text);
    await stop.waitFor();
    return release;
  }

  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(new URL("/", page.url()).href);
  const releaseA = await hold(a);
  await model.click();
  await page.getByRole("option", { name: codex }).click();
  await input.fill("A 的草稿");
  await input.press("Enter");
  const buffer = await model.screenshot();
  await page.locator('input[type="file"]').setInputFiles({ name: "draft.png", mimeType: "image/png", buffer });
  await link("新对话").click();
  await log.waitFor({ state: "detached", timeout: 3000 });
  check(!await preview.count() && !await input.inputValue(), "新对话不应带入其他草稿");
  const releaseB = await hold(b);
  await input.fill("B 的草稿");
  const pendingB = page.url();
  check(requests.length === 2 && requests.every(body => body.id === "new"), "不同首轮可并发，同一轮不能重复发送");
  check(requests[0].model === "deepseek:deepseek-flash" && requests[1].model === codex, "请求使用发送时的模型");
  releaseA();
  await sidebar.locator('a[href^="/chat/"]').filter({ hasText: a }).waitFor({ timeout: 5000 });
  check(page.url() === pendingB && await input.inputValue() === "B 的草稿", "A 后台完成不抢占 B");
  await page.goBack();
  await page.waitForURL("**/chat/*", { timeout: 5000 });
  await preview.waitFor({ timeout: 3000 });
  check(await input.inputValue() === "A 的草稿", "首轮保存后保留文字和图片");
  check(await log.locator(".reply-model").textContent() === "deepseek:deepseek-flash", "不能改写本轮来源");
  check(await model.textContent() === codex, "保留下一轮选择");
  const savedA = page.url();
  await page.getByRole("button", { name: "移除谱图 1" }).click();
  const fail = await hold("模拟失败");
  check(requests.at(-1).model === codex && savedA.endsWith("/" + requests.at(-1).id), "下一轮使用新选择和正式 ID");
  await link(b).click();
  await log.getByText(b, { exact: true }).waitFor({ timeout: 3000 });
  fail();
  await sidebar.getByLabel("回复失败").waitFor({ timeout: 5000 });
  check(await stop.isVisible() && !await log.getByRole("alert").count(), "其他会话失败不能影响正在生成的会话");
  releaseB();
  await page.waitForURL("**/chat/*", { timeout: 5000 });
  check(page.url() !== savedA && await input.inputValue() === "B 的草稿", "B 独立保存");
  await link(a).click();
  await log.getByRole("button", { name: "重试" }).waitFor();
  await link("新对话").click();
  await log.waitFor({ state: "detached", timeout: 3000 });
  const failFirst = await hold("模拟失败");
  await link(b).click();
  await log.getByText(b, { exact: true }).waitFor({ timeout: 3000 });
  failFirst();
  const failed = link("模拟失败");
  await sidebar.locator(".conversation-row").filter({ hasText: "模拟失败" }).getByLabel("回复失败").waitFor({ timeout: 3000 });
  await failed.click();
  await log.getByRole("alert").waitFor();
  await ask("慢速回复");
  await log.getByText("第一拍", { exact: true }).waitFor({ timeout: 5000 });
  await link(b).click();
  await log.getByText(b, { exact: true }).waitFor({ timeout: 3000 });
  const finish = await hold("继续练习");
  await link("慢速回复").click();
  await log.getByText("第一拍", { exact: true }).waitFor({ timeout: 3000 });
  await stop.click();
  await log.getByText("已停止生成").waitFor({ timeout: 3000 });
  await link(b).click();
  await log.getByText(b, { exact: true }).waitFor({ timeout: 3000 });
  await stop.waitFor({ timeout: 3000 });
  finish();
  await log.getByRole("button", { name: "重新生成" }).waitFor({ timeout: 5000 });
  check(await log.getByText("第一个问题是" + b, { exact: true }).count() === 2, "B 应完整保留两轮");
  await link("新对话").click();
  await log.waitFor({ state: "detached", timeout: 3000 });
  await input.fill("还没发送");
  await link(b).click();
  await log.getByText(b, { exact: true }).waitFor({ timeout: 3000 });
  await model.click();
  await page.getByRole("option", { name: /deepseek-flash/ }).click();
  await link("新对话").click();
  await log.waitFor({ state: "detached", timeout: 3000 });
  check(await input.inputValue() === "还没发送" && await model.textContent() === codex, "空白页草稿也保留自己的模型");
  return "首轮并发、后台保存与失败、文字和图片草稿、下一轮模型和独立停止通过";
}
