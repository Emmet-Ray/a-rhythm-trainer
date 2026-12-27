// 使用 tests.test_chat:create_chat_app 的临时后端，只操作本次创建的对话。
async page => {
  const check = (value, message) => { if (!value) throw Error(message); };
  const home = new URL("/", page.url()).href;
  const input = page.getByRole("textbox", { name: "消息" });
  const button = name => page.getByRole("button", { name, exact: true });
  const dialog = name => page.getByRole("dialog", { name, exact: true });
  const create = async text => {
    await page.getByRole("heading", { name: "今天想练什么节奏？" }).waitFor();
    await input.fill(text);
    await input.press("Enter");
    await page.waitForURL("**/chat/*", { timeout: 5000 });
    await page.getByRole("log").getByText("第一个问题是" + text).waitFor();
    return new URL(page.url()).pathname;
  };
  const row = path => page.locator(".conversation-row:visible").filter({ has: page.locator(`a[href="${path}"]`) });
  const action = async (path, name) => {
    await row(path).getByRole("button", { name: /管理对话/ }).click({ timeout: 4000 });
    await dialog("对话操作").getByRole("button", { name }).click({ timeout: 4000 });
  };
  const failOnce = path => page.route("**/api/assistant/conversations/" + path.split("/").at(-1),
    route => route.fulfill({ status: 503 }), { times: 1 });

  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(home);
  const first = await create("重音在哪一拍？");
  await action(first, "重命名");
  const title = dialog("重命名对话").getByRole("textbox");
  await title.waitFor({ timeout: 3000 });
  check(await title.evaluate(el => el === document.activeElement), "重命名应聚焦标题输入框");
  await title.fill("   ");
  check(await button("保存").isDisabled(), "空标题不能保存");
  await title.fill("长".repeat(41));
  check(await button("保存").isDisabled(), "过长标题不能保存");
  await title.fill("  四拍子的重音  ");
  await failOnce(first);
  await title.press("Enter");
  await dialog("重命名对话").getByRole("alert").waitFor({ timeout: 3000 });
  check(await title.inputValue() === "  四拍子的重音  ", "保存失败应保留草稿");
  await button("保存").click();
  await row(first).getByRole("link", { name: "四拍子的重音" }).waitFor({ timeout: 3000 });
  check(new URL(page.url()).pathname === first && await page.getByRole("log").isVisible(), "改名不能切换会话");
  await page.reload();
  await row(first).getByRole("link", { name: "四拍子的重音" }).waitFor({ timeout: 3000 });
  await input.waitFor();
  await page.getByRole("link", { name: "新对话" }).click();
  const second = await create("怎样数八分音符？");
  await input.fill("未发送的提问");

  await page.setViewportSize({ width: 390, height: 844 });
  await button("历史对话").click();
  await action(first, "删除");
  check(await button("取消").evaluate(el => el === document.activeElement), "删除确认默认应聚焦取消");
  await button("取消").click();
  await dialog("删除对话").waitFor({ state: "hidden" });
  await action(first, "删除");
  await failOnce(first);
  await button("删除").click();
  await dialog("删除对话").getByRole("alert").waitFor({ timeout: 3000 });
  await button("删除").click();
  await row(first).waitFor({ state: "hidden", timeout: 3000 });
  await button("关闭历史对话").click();
  check(new URL(page.url()).pathname === second && await input.inputValue() === "未发送的提问",
    "删除其他对话应保留当前对话和草稿");
  await page.goBack();
  await page.getByText("对话不存在。").waitFor({ timeout: 3000 });
  check(await page.getByRole("log").count() === 0, "后退不能恢复已删除对话的缓存");
  await page.goForward();
  await input.waitFor();
  await input.fill("删除时清空这份草稿");
  await button("历史对话").click();
  await action(second, "删除");
  await button("删除").click();
  await page.waitForURL(home, { timeout: 3000 });
  await page.getByRole("heading", { name: "今天想练什么节奏？" }).waitFor();
  await dialog("历史对话").waitFor({ state: "hidden", timeout: 3000 });
  check(await input.inputValue() === "", "删除当前对话后应清空草稿");
  return "改名校验、保存重试、删除确认与重试、草稿保留和历史缓存清理通过";
}
