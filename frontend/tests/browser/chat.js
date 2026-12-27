// 仅对接 tests.test_chat:create_chat_app 的临时后端，启动命令见前端 README。
async page => {
  const check = (value, message) => { if (!value) throw Error(message); };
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
  await page.getByRole("link", { name: "练习", exact: true }).click();
  await page.getByRole("heading", { name: "练习", exact: true }).waitFor();
  await page.getByRole("link", { name: "节奏助手", exact: true }).click();
  await ask("举个例子");
  await replies.nth(1).waitFor({ timeout: 5000 });
  await ask("慢速回复");
  await log.getByText("第一拍", { exact: true }).waitFor({ timeout: 5000 });
  await page.getByRole("button", { name: "停止生成" }).click();
  await send.waitFor({ timeout: 2000 });
  check(!(await log.innerText()).includes("最后一拍"), "应能在流结束前停止");
  await ask("模拟失败");
  const alert = page.getByRole("alert");
  await alert.waitFor({ timeout: 5000 });
  check(await alert.innerText() === "助手暂时无法回复，请稍后再试。", "页面应显示通用错误提示");
  await ask("再试一次");
  await replies.nth(2).waitFor({ timeout: 5000 });
  check(await alert.count() === 0, "再次发送应清除错误");
  await page.setViewportSize({ width: 390, height: 844 });
  check(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "手机页面溢出");
  await page.reload();
  await input.waitFor();
  check(await log.count() === 0, "刷新应清空临时对话");
  return "流式对话、追问、跨页、停止、失败恢复、手机布局与刷新通过";
}
