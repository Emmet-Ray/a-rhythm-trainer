// 仅对接 tests.test_chat:create_chat_app 的临时后端，启动命令见前端 README。
async page => {
  const check = (value, message) => { if (!value) throw Error(message); };
  const submissions = [];
  page.on("request", request => {
    if (new URL(request.url()).pathname === "/api/chat") submissions.push(request.postDataJSON());
  });
  const input = page.getByRole("textbox", { name: "消息" });
  const send = page.getByRole("button", { name: "发送", exact: true });
  const log = page.getByRole("log");
  const ask = async text => {
    await input.fill(text);
    await input.press("Enter");
  };
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(new URL("/", page.url()).href);
  await page.getByRole("button", { name: "切分音怎么数？" }).click();
  check(await input.inputValue() === "切分音怎么数？", "示例问题应可编辑");
  await input.press("Shift+Enter");
  check((await input.inputValue()).includes("\n"), "Shift+Enter 应换行");
  await input.dispatchEvent("keydown", { key: "Enter", isComposing: true });
  check(await log.count() === 0, "输入法选字时不能提交");
  await send.click();
  const replies = log.getByText("第一个问题是切分音怎么数？", { exact: true });
  await replies.first().waitFor({ timeout: 5000 });
  await send.waitFor();
  await page.getByRole("link", { name: "练习", exact: true }).click();
  await page.getByRole("heading", { name: "练习", exact: true }).waitFor();
  await page.getByRole("link", { name: "节奏助手", exact: true }).click();
  await replies.first().waitFor({ timeout: 5000 });
  await page.reload();
  await replies.first().waitFor({ timeout: 5000 });
  await ask("举个例子");
  await replies.nth(1).waitFor({ timeout: 5000 });
  check(submissions[1].id === submissions[0].id && submissions[1].pydanticAiEntryId, "恢复后应续写同一会话");
  check(submissions[1].messages.length === 1, "追问不应重发历史");
  await ask("慢速回复");
  await log.getByText("第一拍", { exact: true }).waitFor({ timeout: 5000 });
  await page.getByRole("button", { name: "停止生成" }).click();
  await send.waitFor({ timeout: 2000 });
  check(!(await log.innerText()).includes("最后一拍"), "应能在流结束前停止");
  await ask("模拟失败");
  const alert = page.getByRole("alert");
  await alert.waitFor({ timeout: 5000 });
  check(await alert.innerText() === "助手暂时无法回复，请刷新页面后重试。", "页面应显示通用错误提示");
  await ask("再试一次");
  await replies.nth(2).waitFor({ timeout: 5000 });
  check(await alert.count() === 0, "再次发送应清除错误");
  await send.waitFor();
  await page.setViewportSize({ width: 390, height: 844 });
  check(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "手机页面溢出");
  await page.reload();
  await input.waitFor();
  check(await replies.count() === 3, "刷新后应恢复三轮成功的问答，且没有重复");
  const saved = await log.innerText();
  check(!/第一拍|慢速回复|模拟失败/.test(saved), "停止或失败的轮次不应持久化");
  check(saved.includes("举个例子") && saved.includes("再试一次"), "追问历史不完整");

  await page.route("**/api/conversations/*", route => route.fulfill({ status: 503 }), { times: 1 });
  await page.reload();
  await page.getByRole("button", { name: "重新加载" }).click();
  await replies.nth(2).waitFor({ timeout: 5000 });
  return "流式对话、跨页、刷新续聊、停止与失败不入库、恢复重试和手机布局通过";
}
