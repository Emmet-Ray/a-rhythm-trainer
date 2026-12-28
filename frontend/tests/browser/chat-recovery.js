// 仅在临时后端运行。拦截失败的那次请求，手动重试走真实 Adapter 和会话库。
async page => {
  const check = (value, message) => { if (!value) throw Error(message); };
  const input = page.getByRole("textbox", { name: "消息" });
  const log = page.getByRole("log");
  const retry = log.getByRole("button", { name: "重试", exact: true });
  const requests = [];
  let modelRequests = 0;
  page.on("request", request => {
    if (new URL(request.url()).pathname === "/api/assistant/models") modelRequests++;
    if (new URL(request.url()).pathname === "/api/assistant/chat") requests.push(request.postDataJSON());
  });
  const fail = async (text, handler, expected) => {
    const count = requests.length;
    await page.route("**/api/assistant/chat", handler, { times: 1 });
    await input.fill(text);
    await input.press("Enter");
    await log.getByRole("alert").filter({ hasText: expected }).waitFor({ timeout: 3000 });
    check(requests.length === count + 1, "不能自动重发消息");
  };
  const partial = errorText => route => {
    const frames = [{ type: "start" }, { type: "text-start", id: "1" },
      { type: "text-delta", id: "1", delta: "半段回复" }];
    if (errorText) frames.push({ type: "error", errorText });
    return route.fulfill({ contentType: "text/event-stream",
      body: frames.map(frame => "data: " + JSON.stringify(frame) + "\n\n").join("") });
  };
  const resend = async text => {
    const failed = requests.at(-1);
    const replies = log.getByText("第一个问题是切分音", { exact: true });
    const previous = await replies.count();
    await input.fill("下一句草稿");
    await retry.click({ timeout: 3000 });
    await replies.nth(previous).waitFor({ timeout: 5000 });
    await page.getByRole("button", { name: "发送", exact: true }).waitFor();
    const sent = requests.at(-1);
    check(sent.trigger === "submit-message" && sent.id === failed.id && sent.pydanticAiEntryId === failed.pydanticAiEntryId,
      "重试必须按原会话版本重新提交");
    check(sent.messages.length === 1 && sent.messages[0].id === failed.messages[0].id,
      "重试应复用原提问的消息 ID");
    check(await input.inputValue() === "下一句草稿", "重试不能覆盖下一句草稿");
    check(await log.getByText(text, { exact: true }).count() === 1 && await retry.count() === 0, "重试不应重复提问");
  };

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(new URL("/", page.url()).href);
  await fail("切分音", route => route.fulfill({ status: 503, json: { detail: { code: "model_not_configured" } } }), "所选模型未配置");
  await resend("切分音");
  await page.waitForURL("**/chat/*");
  await fail("再举个例子", route => route.fulfill({ status: 503 }), "助手服务暂时不可用");
  await page.getByRole("button", { name: /^对话模型/ }).click();
  await page.getByRole("option", { name: /deepseek-v4-pro/ }).click();
  await resend("再举个例子");
  check(requests.at(-1).model === "deepseek:deepseek-v4-pro", "应使用重新选择的模型重试");
  check(modelRequests === 1, "聊天、失败和切换模型重试都应复用页面已有的模型列表");
  await fail("继续解释", partial("private DEEPSEEK_API_KEY error"), "回复失败");
  check(!(await log.innerText()).includes("DEEPSEEK_API_KEY"), "不能根据上游异常文本推断密钥缺失");
  await resend("继续解释");
  check(!(await log.innerText()).includes("半段回复"), "应替换失败的部分回复");
  for (const [code, expected] of [
    ["model_auth", "凭证无效"], ["model_quota", "额度不足"], ["model_rate_limit", "过于频繁"],
    ["model_timeout", "超时"], ["model_unavailable", "暂时不可用"], ["model_not_found", "刷新模型列表"],
    ["codex_refresh_failed", "重新登录并重启后端"],
  ]) {
    await fail("继续", partial(code), expected);
    check((await log.getByRole("alert").innerText()).includes("本轮未保存") && await retry.isVisible(), "明确失败可重试");
  }
  await fail("格式错误", route => route.fulfill({ status: 422, body: "DEEPSEEK_API_KEY" }), "格式有误");
  check(await retry.count() === 0, "输入错误不应原样重试");
  await fail("提前结束", partial(), "无法确认");
  check(await retry.count() === 0, "缺少保存确认时不可直接重试");
  await fail("流格式损坏", route => route.fulfill({ contentType: "text/event-stream", body: "data: {\n\n" }), "无法确认");
  check(await retry.count() === 0, "无法解析的流不能视为明确失败");
  await fail("网关超时", route => route.fulfill({ status: 504, body: "private timeout" }), "无法确认");
  check(await retry.count() === 0, "网关超时无法确认后端是否已保存");
  await fail("网络中断", route => route.abort(), "无法确认");
  check(await retry.count() === 0, "断线后不可直接重试");
  await page.reload();
  await log.getByRole("paragraph").nth(5).waitFor({ timeout: 5000 });
  check(await log.getByRole("paragraph").count() === 6, "刷新后应只恢复三轮成功问答");
  check(await log.getByRole("alert").count() === 0, "本地错误提示不能写入历史");
  return "首轮与追问重试、保留草稿、HTTP 与流式错误、缺少确认、断线及持久化通过";
}
