// 使用 tests.test_chat:create_chat_app，核对保存的最后一次请求和当前模型。
async page => {
  const check = (ok, message) => { if (!ok) throw Error(message); };
  const ring = page.getByRole("button", { name: /^上下文窗口/ });
  const details = page.getByRole("dialog", { name: "上下文窗口" });
  const model = page.getByRole("button", { name: /^对话模型/ });
  const input = page.getByRole("textbox", { name: "消息" });
  const used = details.locator("dl > div").filter({ hasText: "已使用" }).locator("dd");
  const ready = () => page.getByRole("button", { name: "重新生成" }).waitFor({ timeout: 5000 });
  const open = async () => {
    await ring.click();
    await page.mouse.move(0, 0);
    await details.waitFor({ timeout: 2000 });
  };
  const close = async () => {
    await page.keyboard.press("Escape");
    await details.waitFor({ state: "hidden", timeout: 2000 });
  };

  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(new URL("/", page.url()).href);
  await input.fill("先出一道缺拍的题");
  await ring.hover();
  await details.getByText("0%").waitFor({ timeout: 2000 });
  check(await input.evaluate(el => el === document.activeElement), "悬停不应抢输入焦点");
  await page.mouse.move(0, 0);
  await details.waitFor({ state: "hidden", timeout: 2000 });
  await input.press("Enter");
  await page.waitForURL("**/chat/*");
  await ready();
  const response = await page.request.get(new URL("/api/assistant/conversations/" + page.url().split("/").at(-1), page.url()).href);
  const { contextTokens, usage } = (await response.json()).messages.at(-1).metadata;
  check(contextTokens > 0 && contextTokens < usage.inputTokens + usage.outputTokens, "工具纠错后上下文应小于整轮开销");
  await open();
  check(await used.innerText() === contextTokens.toLocaleString("zh-CN"), "流式完成后的占用与历史一致");
  await details.getByText("1,000,000 tokens").waitFor();
  await close();
  await page.setViewportSize({ width: 360, height: 760 });
  await page.reload();
  await ready();
  await open();
  check(await used.innerText() === contextTokens.toLocaleString("zh-CN"), "刷新后恢复占用");
  await close();

  await input.fill("慢速回复");
  await input.press("Enter");
  await page.getByRole("log").getByText("第一拍", { exact: true }).waitFor({ timeout: 5000 });
  await open();
  check(await used.innerText() === contextTokens.toLocaleString("zh-CN"), "生成中保留上次保存的占用");
  await close();
  await page.getByRole("button", { name: "停止生成" }).click();
  await page.getByRole("log").getByText("已停止生成").waitFor({ timeout: 3000 });
  await model.click();
  const codex = page.getByRole("option", { name: /gpt-5.4/ });
  await codex.getByText("272K").waitFor();
  await codex.click();
  await open();
  await details.getByText("按上一模型的用量估算").waitFor();
  await details.getByText((272000 - contextTokens).toLocaleString("zh-CN"), { exact: true }).waitFor();
  await close();
  await model.click();
  await page.getByRole("option", { name: /deepseek-v4-pro/ }).click();
  await open();
  check(!(await details.innerText()).includes("%") && (await details.innerText()).includes("未知"), "缺少容量不能猜测比例");
  check(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "窄屏上下文面板不溢出");
  return "上下文悬停与点击、工具纠错、历史恢复、生成中占用、跨模型估算和未知容量通过";
}
