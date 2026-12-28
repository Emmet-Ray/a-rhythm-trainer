// 在独立的 tests.test_chat:create_chat_app 后端及临时数据目录运行。
async page => {
  const check = (ok, message) => { if (!ok) throw Error(message); };
  const sent = [];
  page.on("request", request => {
    if (new URL(request.url()).pathname === "/api/assistant/chat") sent.push(request.postDataJSON());
  });
  const model = page.getByRole("button", { name: /^对话模型/ });
  const replyModel = page.getByRole("log").locator(".reply-model");
  const input = page.getByRole("textbox", { name: "消息" });
  const button = name => page.getByRole("button", { name, exact: true });
  const pro = "deepseek:deepseek-v4-pro";
  const codex = "openai-codex:gpt-5.4";
  const waitModel = value => button("对话模型，" + value).waitFor({ timeout: 5000 });
  async function choose(name) {
    await model.click();
    await page.getByRole("option", { name }).click();
    await waitModel(name);
  }
  const home = new URL("/", page.url()).href;
  const catalog = "**/api/assistant/models";
  const composer = page.locator(".assistant-composer");
  for (const width of [1280, 390]) {
    await page.setViewportSize({ width, height: 844 });
    let release;
    const gate = new Promise(resolve => { release = resolve; });
    await page.route(catalog, async route => {
      await gate;
      await route.fulfill({ status: 503 });
    }, { times: 1 });
    await page.goto(home);
    await composer.getByRole("status").filter({ hasText: "正在加载模型列表" }).waitFor({ timeout: 3000 });
    await input.fill("加载时可以先写问题");
    const bounds = async () => JSON.stringify([await composer.boundingBox(), await input.boundingBox()]);
    const loading = await bounds();
    check(await button("发送").isDisabled(), "未加载模型时禁止发送");
    release();
    const retry = button("模型加载失败，点击重试");
    await retry.waitFor({ timeout: 3000 });
    check(await bounds() === loading, "失败重试入口不改变输入框布局");
    await retry.click();
    await waitModel("deepseek:deepseek-flash");
    check(await bounds() === loading, "加载完成后输入框位置与尺寸保持稳定");
    check(await input.inputValue() === "加载时可以先写问题" && !sent.length, "重试保留草稿且不会发送");
  }
  await page.route(catalog, route => route.fulfill({ json: { models: [], providers: {}, deepSeekKeySource: null } }), { times: 1 });
  await page.goto(home);
  await composer.getByRole("link", { name: "配置模型" }).click();
  await page.waitForURL("**/settings?category=assistant");
  await page.setViewportSize({ width: 1280, height: 844 });
  await page.goto(home);
  await model.click();
  const picker = page.getByRole("dialog", { name: "选择模型" });
  const search = picker.getByPlaceholder("搜索模型");
  await search.waitFor();
  check(await search.evaluate(el => el === document.activeElement), "打开后自动聚焦搜索");
  await picker.getByText("DeepSeek", { exact: true }).waitFor();
  await picker.getByText("ChatGPT", { exact: true }).waitFor();
  await picker.getByRole("option", { name: /deepseek-flash/ }).getByLabel("当前模型").waitFor();
  await search.fill("no-such-model-xyz");
  await picker.getByText("没有匹配的模型").waitFor();
  await search.fill("v4-pro");
  await search.press("Enter");
  await waitModel(pro);
  check(await button("上传谱图").isDisabled(), "仅文字模型不允许选择图片");
  await input.fill("模型选择");
  await input.press("Enter");
  await page.waitForURL("**/chat/*");
  await button("重新生成").waitFor();
  const first = page.url();
  await waitModel(pro);
  check(sent.at(-1).model === pro, "提交应携带所选模型");
  await choose(codex);
  check(await replyModel.textContent() === pro, "切换模型不应改写已有回复的模型");
  await button("重新生成").click();
  await button("重新生成").waitFor();
  check(sent.at(-1).model === codex && sent.at(-1).trigger === "regenerate-message", "重新生成使用新模型");
  await choose(pro);
  check(await replyModel.textContent() === codex, "重新生成后应显示新回复使用的模型");
  await page.reload();
  await waitModel(codex);
  check(await replyModel.textContent() === codex, "刷新后保留本轮模型");
  await page.getByRole("link", { name: "新对话", exact: true }).click();
  await waitModel(pro);
  await page.route("**/api/assistant/models", async route => {
    const response = await route.fetch();
    const data = await response.json();
    data.models = data.models.filter(m => m.id !== codex);
    await route.fulfill({ response, json: data });
  });
  await page.goto(first);
  await waitModel("选择模型");
  await replyModel.waitFor();
  check(await replyModel.textContent() === codex, "模型不可用时仍显示已保存的模型 ID");
  await input.fill("继续");
  check(await button("发送").isDisabled(), "历史模型不可用时不能静默更换提供商");
  await model.click();
  await picker.getByText("上次使用的模型不可用", { exact: false }).waitFor();
  await picker.getByRole("option", { name: pro }).click();
  await waitModel(pro);
  check(await button("发送").isEnabled(), "重新选择模型后应能发送");
  await page.unroute("**/api/assistant/models");
  await page.route("**/api/assistant/conversations/*", async route => {
    const response = await route.fetch();
    const data = await response.json();
    delete data.messages.at(-1).metadata.model;
    await route.fulfill({ response, json: data });
  });
  await page.reload();
  await input.fill("继续");
  await waitModel("选择模型");
  check(await replyModel.count() === 0, "历史未记录模型时不应推测回复来源");
  const usage = page.getByRole("log").getByRole("button", { name: /查看用量明细/ });
  check((await usage.innerText()).endsWith(" tokens"), "未记录模型时可通过总量查看明细");
  check(await button("发送").isDisabled(), "历史未记录模型时不能自动选用列表首项");
  await page.unroute("**/api/assistant/conversations/*");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(new URL("/settings?category=assistant", page.url()).href);
  const key = page.getByLabel("DeepSeek API Key");
  await button("管理 ChatGPT").click();
  await page.getByRole("dialog", { name: "ChatGPT" }).getByText("1 个模型").waitFor();
  await button("关闭模型服务管理").click();
  await button("管理 DeepSeek").click();
  await key.waitFor();
  await key.fill("sk-unsaved");
  await page.route("**/api/assistant/models?refresh=true", async route => {
    const response = await route.fetch();
    const data = await response.json();
    data.models.push({ id: "deepseek:future", name: "Future", supportsImages: true });
    await route.fulfill({ response, json: data });
  }, { times: 1 });
  await button("刷新模型列表").click();
  await page.getByText(/3 个模型/).waitFor();
  check(await key.inputValue() === "sk-unsaved", "刷新列表应保留尚未保存的密钥输入");
  await button("取消").click();
  await button("打开导航菜单").click();
  await page.getByRole("link", { name: "节奏助手", exact: true }).click();
  await choose("Future");
  check(await button("上传谱图").isEnabled(), "刷新后能选到新增的图片模型");
  await page.goto(new URL("/settings?category=assistant", page.url()).href);
  const fake = "sk-only-browser-test";
  await button("管理 DeepSeek").click();
  check(!await key.inputValue(), "取消后不保留密钥草稿");
  const dialog = page.getByRole("dialog", { name: "DeepSeek" });
  await page.route("**/api/assistant/models/deepseek", route => route.abort(), { times: 1 });
  await key.fill(fake);
  await button("保存").click();
  await dialog.getByRole("alert").filter({ hasText: "无法确认配置是否已保存" }).waitFor({ timeout: 3000 });
  for (const [code, expected] of [
    ["model_auth", "API Key 无效"], ["model_quota", "额度不足"], ["model_rate_limit", "过于频繁"],
    ["model_timeout", "超时"], ["model_unavailable", "暂时不可用"], ["private", "无法验证"],
  ]) {
    await page.route("**/api/assistant/models/deepseek", route => route.fulfill({
      status: 400, json: { detail: { code, message: "private " + fake } },
    }), { times: 1 });
    await key.fill(fake);
    await button("保存").click();
    await dialog.getByRole("alert").filter({ hasText: expected }).waitFor({ timeout: 3000 });
    check(!(await dialog.innerText()).includes("private"), "验证失败不能回显上游错误");
    check(await key.inputValue() === fake && await dialog.getByText("2 个模型").isVisible(), "验证失败后保留输入和可用模型");
  }
  await key.fill(fake);
  await button("保存").click();
  await page.getByText("API Key 已保存").waitFor();
  await button("管理 DeepSeek").click();
  await button("移除 API Key").waitFor();
  check(!await key.inputValue() && !await page.evaluate(s => JSON.stringify(localStorage).includes(s), fake), "不能回显或缓存密钥");
  check(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "窄屏设置不应溢出");
  await page.reload();
  await button("管理 DeepSeek").click();
  await button("移除 API Key").click();
  await button("移除").click();
  await page.getByText("API Key 已移除").waitFor();
  await button("管理 DeepSeek").click();
  await button("刷新模型列表").waitFor();
  check(await button("移除 API Key").count() === 0, "不能用设置页清除进程环境变量");
  return "原位加载和重试、配置入口、模型选择、重新生成、历史与偏好、失效保护、窄屏密钥保存和清除通过";
}
