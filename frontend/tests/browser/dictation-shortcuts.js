// 在独立测试来源运行，固定谱面用于逐小节验证键盘输入。
async page => {
  const check = (ok, message) => { if (!ok) throw Error(message); };
  const button = name => page.getByRole("button", { name, exact: true });
  const keys = async (...sequence) => {
    for (const key of sequence) await page.keyboard.press(key);
  };
  const note = noteValue => ({ kind: "note", noteValue });
  const rest = noteValue => ({ kind: "rest", noteValue });
  const exercise = {
    timeSignature: { beats: 4, beatType: 4 },
    measures: [
      [{ ...note("quarter"), dots: 1 }, note("eighth"),
        { kind: "triplet", notes: Array.from({ length: 3 }, () => note("eighth")) }, rest("quarter")],
      [note("half"), rest("half")],
      [note("whole")],
      [rest("whole")],
      [note("half"), note("quarter"), rest("eighth"), note("sixteenth"), rest("sixteenth")],
    ].map(elements => ({ elements })),
  };
  await page.route("**/api/custom-exercises/keyboard", route => route.fulfill({ json: {
    id: "keyboard", name: "键盘听写", mode: "dictation", created_at: "2026-10-13T00:00:00Z", exercise,
  } }));
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto(new URL("/custom/dictation/keyboard", page.url()).href);
  const selected = async index => check(await button("小节 " + index).getAttribute("aria-pressed") === "true", "应选中小节 " + index);
  const verify = async index => {
    await keys("v");
    await button("跳到小节 " + index + "，正确").waitFor({ timeout: 2000 });
  };
  const remove = button("删除末尾");
  await button("四分音符").waitFor();
  const scope = page.getByRole("checkbox", { name: "仅播放当前小节", exact: true });
  const bpm = page.getByRole("spinbutton", { name: "速度 BPM" });
  const expectKey = async (name, key) => {
    const cap = button(name).locator("kbd");
    check(await cap.isVisible() && await cap.textContent() === key, name + " 应显示 " + key);
  };
  await expectKey("播放题目", "L");
  await expectKey("播放我的答案", "A");
  await expectKey("验证当前小节", "V");
  await expectKey("查看答案", "R");
  check(await page.locator(".practice-scope-toggle kbd").innerText() === "B", "播放范围应显示 B");
  await keys("ArrowUp", "Shift+ArrowUp", "ArrowDown");
  check(await bpm.inputValue() === "65", "普通调速 1，Shift 调速 5");
  await keys("Shift+ArrowDown", "b");
  check(await bpm.inputValue() === "60" && await scope.isChecked(), "键盘切换单小节播放");
  await keys("b");
  for (const [initial, key, limit] of [["42", "Shift+ArrowDown", "40"], ["239", "Shift+ArrowUp", "240"]]) {
    await bpm.fill(initial);
    await bpm.press("Enter");
    await keys(key, key);
    check(await bpm.inputValue() === limit, "调速不超过边界 " + limit);
  }
  await bpm.fill("60");
  await bpm.press("Enter");
  const keycap = () => button("四分音符").evaluate(el => getComputedStyle(el, "::before").content);
  check((await keycap()).includes("D"), "桌面按钮显示键帽");
  const notes = await button("四分音符").boundingBox();
  const rests = await button("四分休止符").boundingBox();
  const pattern = await page.getByRole("group", { name: "常见节奏型" }).getByRole("button").first().boundingBox();
  const clear = button("清空当前小节");
  check(notes.x === rests.x && notes.width === rests.width, "同一时值的音符和休止符应对齐");
  check(notes.y === pattern.y && notes.y === (await remove.boundingBox()).y && rests.y === (await clear.boundingBox()).y,
    "宽屏三组按钮按行对齐");
  await keys("d");
  for (const width of [1024, 768, 320, 390]) {
    await page.setViewportSize({ width, height: 844 });
    check(await page.locator(".rhythm-editor-controls").evaluate(el => el.scrollWidth <= el.clientWidth),
      "作答区横向溢出 " + width);
  }
  check(!(await keycap()).includes("D"), "手机隐藏键帽");
  check(!await button("播放题目").locator("kbd").isVisible(), "手机隐藏行内键帽");
  check(await remove.isEnabled(), "重排不丢失作答");
  await clear.click();
  await button("查看快捷键").click();
  const help = await page.getByRole("dialog", { name: "快捷键" }).boundingBox();
  check(help.x >= 0 && help.x + help.width <= 390 && help.y >= 0 && help.y + help.height <= 844, "窄屏快捷键帮助应完整可见");
  await keys("2", "d", "Shift+g", "b", "ArrowUp", "Escape");
  await page.setViewportSize({ width: 1280, height: 900 });
  await selected(1);
  check(await remove.isDisabled(), "帮助浮层应隔离按键");
  check(await bpm.inputValue() === "60" && !await scope.isChecked(), "帮助浮层隔离播放范围和调速");
  await bpm.focus();
  await keys("ArrowRight", "d", "Shift+f", "b", "ArrowUp");
  check(await bpm.inputValue() === "61" && !await scope.isChecked() && await bpm.evaluate(el => el === document.activeElement),
    "速度输入框保留原生按键和焦点");
  await keys("ArrowDown", "Enter");
  await selected(1);
  check(await remove.isDisabled(), "速度输入时不应写入音符");
  await button("四分音符").focus();
  await keys("ArrowLeft", "9", "Shift+2", "Shift+t");
  await selected(1);
  check(await remove.isDisabled(), "未绑定的 Shift 组合不能输入");
  await keys("d", ".", ".", ".", "f", "t", "Backspace", "t", "Shift+d", "g");
  await page.getByText(/添加这个符号会超出/).waitFor();
  await selected(1);
  await verify(1);
  await keys("ArrowRight", "w", "Shift+w");
  await verify(2);
  await keys("Shift+Backspace");
  await selected(2);
  check(await remove.isDisabled() && await button("跳到小节 2").isVisible(), "清空整小节并撤销该小节的判定");
  check(await button("跳到小节 1，正确").isVisible(), "清空不影响其他小节");
  await keys("w", "Shift+w");
  await verify(2);
  await keys("4", "Shift+q", "ArrowLeft", "q");
  await verify(3);
  await keys("4", "r");
  await button("返回作答").waitFor();
  const referenceSelected = async index => check(
    await button("跳到小节 " + index).getAttribute("aria-pressed") === "true", "参考答案应选中小节 " + index);
  await referenceSelected(4);
  await expectKey("返回作答", "R");
  await keys("b");
  check(await scope.isChecked(), "查看答案时 B 仍切换播放范围");
  await scope.focus();
  await keys("ArrowRight");
  await referenceSelected(5);
  check(await button("播放我的答案").isDisabled(), "参考答案第 5 小节尚无作答");
  await keys("2", "ArrowLeft");
  await referenceSelected(1);
  await keys("a");
  await button("停止").waitFor();
  await expectKey("停止", "S");
  await keys("s");
  await button("跳到小节 2").click();
  await referenceSelected(2);
  const playRecord = page.waitForRequest(request => {
    if (request.method() !== "PUT" || !request.url().includes("/attempts/")) return false;
    return request.postDataJSON().attempt.measures.some(measure => measure.questionPlayCount);
  });
  await keys("l");
  await page.getByRole("img", { name: /^预备拍/ }).waitFor();
  await keys("ArrowRight");
  await referenceSelected(3);
  check(await button("停止").isVisible(), "参考答案切换小节不能中断已开始的播放");
  await keys("s", "Shift+Backspace", "Backspace", "d", "v", "r");
  const counts = (await playRecord).postDataJSON().attempt.measures.map(measure => measure.questionPlayCount);
  check(counts.join() === "0,1,0,0,0", "听题记录应归属播放启动时的参考小节");
  await selected(4);
  check(await button("跳到小节 4").isVisible(), "查看答案时禁止验证隐藏的作答");
  await keys("r");
  await referenceSelected(3);
  await keys("r");
  await selected(4);
  await verify(4);
  await keys("ArrowRight", "ArrowRight");
  await selected(5);
  await button("二分音符").click();
  await keys("d", "Shift+f", "g", "Shift+g");
  await verify(5);
  await keys("1", "Shift+Backspace", "Backspace");
  await selected(1);
  check(await remove.isDisabled() && await button("跳到小节 1，正确").isVisible(), "完成后只能浏览小节");
  await button("编辑").click();
  await button("增加小节").waitFor();
  await keys("ArrowUp", "Shift+ArrowDown");
  check(await bpm.inputValue() === "60", "编辑题目时不接管调速快捷键");
  check(!await page.locator(".rhythm-editor-controls [aria-keyshortcuts]").count(), "编辑模式不应显示听写键位");
  return "听写输入、小节导航、判题和焦点隔离通过";
}
