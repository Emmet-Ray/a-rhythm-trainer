// 使用 tests.test_chat:create_chat_app 和临时数据库，核对前端缓存与会话库当前分支。
async page => {
  const check = (ok, message) => { if (!ok) throw Error(message); };
  const requests = [];
  page.on("request", request => {
    if (new URL(request.url()).pathname === "/api/assistant/chat") requests.push(request.postDataJSON());
  });
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(new URL("/", page.url()).href);
  const input = page.getByRole("textbox", { name: "消息" });
  const log = page.getByRole("log");
  const button = (name, area = page) => area.getByRole("button", { name, exact: true });
  const regenerate = button("重新生成", log);
  const card = log.getByRole("article");
  const ask = async text => { await input.fill(text); await input.press("Enter"); };
  const ready = () => regenerate.waitFor({ timeout: 5000 });
  await ask("切分音");
  await page.waitForURL("**/chat/*");
  await ready();
  const url = new URL("/api/assistant/conversations/" + page.url().split("/").at(-1), page.url()).href;
  const history = async () => (await page.request.get(url)).json();
  const times = log.locator("time");
  const usageButtons = log.getByRole("button", { name: /查看用量明细/ });
  const usageButton = usageButtons.last();
  async function checkUsage(data) {
    const turns = data.messages.filter(m => m.role === "user").length;
    const { model, usage } = data.messages.at(-1).metadata;
    check(await usageButtons.count() === turns, "每轮仅展示一个模型与用量入口");
    check(await usageButton.innerText() === model && !await log.getByText(/^[\d,]+ tokens$/).count(),
      "回复下方只用模型名展开用量，不重复展示总量");
    check(await times.count() === turns * 2, "提问和回复各显示一次时间，工具步骤不重复显示");
    check(await times.last().getAttribute("datetime") === data.messages.at(-1).metadata.pydantic_ai.timestamp,
      "回复时间与正式历史一致");
    const total = (usage.inputTokens + usage.outputTokens).toLocaleString("zh-CN");
    check((await usageButton.getAttribute("aria-label")).includes(total + " tokens"),
      "当前回复的用量与保存的输入、输出合计一致");
  }
  const first = await history();
  await checkUsage(first);
  const sentAt = await times.first().getAttribute("datetime");
  check(sentAt && /^\d{2}:\d{2}$/.test(await times.first().innerText()), "提问显示本地时分");
  const details = page.getByRole("dialog", { name: "本轮 Token 用量" });
  await usageButton.click();
  await details.getByText(first.messages.at(-1).metadata.model, { exact: true }).waitFor({ timeout: 2000 });
  await details.getByText("未提供").waitFor({ timeout: 2000 });
  await page.keyboard.press("Escape");
  await details.waitFor({ state: "hidden" });
  await input.fill("还没发出的草稿");
  await regenerate.click();
  await ready();
  const second = await history();
  await checkUsage(second);
  check(await times.first().getAttribute("datetime") === sentAt, "重新生成保留提问时间");
  const request = requests.at(-1);
  check(request.trigger === "regenerate-message" && request.pydanticAiEntryId === first.headId &&
    request.messages.length === 1 && request.messages[0].id === first.messages[0].id, "复用原提问和会话版本");
  check(second.headId !== first.headId && second.messages.length === 2 && await input.inputValue() === "还没发出的草稿",
    "重新生成替换原回复并保留草稿");
  await ask("出一道击拍题");
  await card.waitFor({ timeout: 5000 });
  await ready();
  check(requests.at(-1).pydanticAiEntryId === second.headId, "续聊使用新版本");
  const original = await history();
  await checkUsage(original);
  const exerciseId = data => data.messages.flatMap(message => message.parts)
    .find(part => part.type === "tool-create_rhythm_exercise").output.id;
  await page.reload();
  await ready();
  await checkUsage(original);
  check(await times.first().getAttribute("datetime") === sentAt, "刷新后仍显示原提问时间");
  await page.route("**/api/assistant/chat", route => route.fulfill({ status: 503 }), { times: 1 });
  await regenerate.click();
  await log.getByRole("alert").waitFor({ timeout: 3000 });
  check(await card.count() === 1 && await button("开始击拍").isEnabled() && !await button("重试").count(), "失败恢复原卡片，不能当成未保存的提问重试");
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  await page.route("**/api/assistant/chat", async route => { await gate; await route.abort(); }, { times: 1 });
  await regenerate.click();
  await button("停止生成").click();
  release();
  await log.getByText("已停止生成").waitFor({ timeout: 3000 });
  check(await card.count() === 1 && (await history()).headId === original.headId, "停止保留原卡片和历史");
  await checkUsage(original);
  const count = requests.length;
  await regenerate.click();
  await ready();
  check(requests.length === count + 1 && requests.at(-1).trigger === "regenerate-message", "点击一次直接重新生成含卡片的回复");
  const updated = await history();
  await checkUsage(updated);
  check(exerciseId(updated) !== exerciseId(original) && updated.messages.length === original.messages.length,
    "刷新后重新生成应替换整轮工具和文字");
  check(await card.count() === 1 && await log.getByRole("group", { name: "你", exact: true }).count() === 2, "提问和练习不重复");
  await page.getByRole("link", { name: "新对话" }).click();
  await page.getByRole("navigation", { name: "历史会话" }).getByRole("link", { name: "切分音", exact: true }).first().click();
  await ready();
  check(await card.count() === 1 && await log.getByRole("group", { name: "你", exact: true }).count() === 2, "缓存与最新历史一致");
  await checkUsage(updated);
  // 模拟模型没有缓存数据，用带明细的历史响应检查窄屏展示。
  await page.setViewportSize({ width: 390, height: 740 });
  delete updated.messages[1].metadata.usage;
  updated.messages.at(-1).metadata.model = "deepseek:" + "long-model-name-".repeat(5);
  updated.messages.at(-1).metadata.usage = {
    inputTokens: 1200, outputTokens: 50, cachedInputTokens: 900, reasoningTokens: 12,
  };
  await page.route(url, route => route.fulfill({ json: updated }));
  await page.reload();
  await usageButton.waitFor({ timeout: 5000 });
  check(await usageButtons.count() === 1 && await log.getByText(updated.messages[1].metadata.model, { exact: true }).count() === 1,
    "没有用量时仍显示模型名，不提供空弹窗");
  check(await log.evaluate(el => el.scrollWidth <= el.clientWidth), "长模型名不能撑宽消息区");
  await usageButton.click();
  await details.waitFor({ timeout: 2000 });
  await details.getByText(updated.messages.at(-1).metadata.model, { exact: true }).waitFor({ timeout: 2000 });
  check(await details.evaluate(el => el.scrollWidth <= el.clientWidth), "窄屏下弹窗能展示完整模型名");
  check((await details.locator("dt, dd").allTextContents()).join(" ") ===
    "输入 1,200 缓存命中 (75%) 900 缓存未命中 300 输出 50 其中推理 12 本轮合计 1,250 tokens",
    "缓存和推理均为分项，不重复计入 token 总数");
  return "整轮替换、草稿保留、一键换题、失败和停止恢复、历史缓存与 token 明细通过";
}
