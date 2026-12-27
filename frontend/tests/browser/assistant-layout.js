// 使用 tests.assistant_browser 隔离后端和模拟模型。
async (page) => {
  const instance = await page.request.get(new URL('/api/test/assistant', page.url()).href);
  if (!instance.ok() || !(await instance.json()).isolated) throw Error('需要 tests.assistant_browser 模拟后端');
  await page.evaluate(() => localStorage.setItem('rhythm:assistant-model:v1', JSON.stringify({ provider: 'deepseek', model: 'test' })));
  function check(value, message) { if (!value) throw new Error(message); }
  await page.addInitScript(() => {
    window.practiceAudioContexts = [];
    const NativeAudioContext = window.AudioContext;
    window.AudioContext = new Proxy(NativeAudioContext, {
      construct(target, args) { const context = Reflect.construct(target, args); window.practiceAudioContexts.push(context); return context; },
    });
    window.assistantNewFocusCount = 0;
    document.addEventListener('focusin', event => {
      if (event.target instanceof Element && event.target.matches('.assistant-sidebar-new')) window.assistantNewFocusCount++;
    });
  });
  const origin = new URL(page.url()).origin;
  await page.unrouteAll({ behavior: 'ignoreErrors' });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  const exercise = { title: '八分音符入门', mode: 'tapping', description: '测试练习',
    exercise: { timeSignature: { beats: 4, beatType: 4 }, measures: [1, 2].map(() => ({
      elements: Array.from({ length: 8 }, () => ({ kind: 'note', noteValue: 'eighth' })),
    })) } };
  let created = 0;
  const submissions = [];
  let releaseResponse;
  let deferResponse = false;
  await page.route('**/api/assistant/sessions/*/messages', async route => {
    const body = route.request().postDataJSON();
    submissions.push(body);
    if (deferResponse) await new Promise(resolve => { releaseResponse = resolve; });
    if (body.pydanticAiEntryId) return route.continue();
    created++;
    return route.continue({ headers: { ...route.request().headers(), 'x-test-exercise': encodeURIComponent(JSON.stringify(exercise)) } });
  });
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto(origin);
  await page.getByRole('heading', { name: '今天想练什么节奏？' }).waitFor();
  check(await page.evaluate(() => window.assistantNewFocusCount) === 0, '首次打开首页不能自动聚焦新对话');
  await page.reload();
  await page.getByRole('heading', { name: '今天想练什么节奏？' }).waitFor();
  check(await page.evaluate(() => window.assistantNewFocusCount) === 0, '刷新首页不能自动聚焦新对话，即使随后焦点又转移');
  const panel = page.locator('#assistant-panel');
  const input = page.getByRole('textbox', { name: '向助手提问' });
  const nav = page.locator('.site-sidebar');
  const home = nav.locator('nav a[href="/"]');
  const practice = nav.getByRole('link', { name: '练习', exact: true });
  check(await input.count() === 1, '首页只能有一个输入框');
  const initialHeight = await input.evaluate(el => el.clientHeight);
  const initialInputBox = await page.locator('.assistant-input-box').boundingBox();
  await input.fill('第一行\n第二行');
  check(await input.evaluate(el => el.clientHeight) > initialHeight, '多行输入展开');
  await input.fill('');
  check(await input.evaluate(el => el.clientHeight) === initialHeight, '清空后恢复输入高度');
  check(!await page.getByRole('button', { name: '打开 AI 助手' }).isVisible(), '首页不显示重复助手入口');
  await page.getByRole('button', { name: '添加内容', exact: true }).click();
  await page.getByRole('option', { name: '生成击拍练习', exact: true }).click();
  check((await input.inputValue()).includes('两小节'), '快捷提示应填入输入框');
  check(submissions.length === 0, '快捷提示不自动调用模型');
  await input.fill('尚未发送的文字');
  await practice.click();
  await page.getByRole('button', { name: '打开 AI 助手' }).click();
  await page.waitForFunction(() => document.activeElement?.id === 'assistant-input');
  check(await input.inputValue() === '尚未发送的文字', '首页切到侧栏应保留草稿');
  check(!await panel.evaluate(el => el.matches(':modal')), '宽屏侧栏不能锁住页面');
  await home.click();
  check(await input.inputValue() === '尚未发送的文字', '返回首页应保留草稿');
  await input.fill('给我一道两小节的击拍练习');
  await page.getByRole('button', { name: '发送', exact: true }).click();
  const card = panel.locator('.exercise-card');
  await card.waitFor();
  const chattingInputBox = await page.locator('.assistant-input-box').boundingBox();
  check(Math.abs(initialInputBox.width - chattingInputBox.width) < 2 && Math.abs(initialInputBox.x - chattingInputBox.x) < 2, '开始聊天前后输入框宽度和左右位置一致');
  check(Math.abs((await card.boundingBox()).x - chattingInputBox.x) < 2, '首页消息和输入框应共用对齐线');
  check(created === 1 && submissions[0].messages[0].metadata.page_context.page === 'home', '首页请求应携带当前页面并只创建一个会话');
  await card.getByRole('button', { name: '跳到小节 2', exact: true }).click();
  await input.fill('卡片切换时保留的草稿');
  const originalScroll = await page.locator('.assistant-messages').evaluate(el => el.scrollTop);
  await panel.getByRole('button', { name: '开始击拍', exact: true }).click();
  const overlay = page.getByRole('dialog', { name: '练习', exact: true });
  const closePractice = async () => {
    await overlay.getByRole('button', { name: '关闭练习', exact: true }).click();
    await overlay.waitFor({ state: 'detached' });
  };
  await overlay.getByRole('region', { name: '击拍训练区' }).waitFor();
  check(new URL(page.url()).pathname === '/', '练习覆盖层不能离开首页');
  check(await home.getAttribute('aria-current') === 'page', '首页高亮保留');
  check(await overlay.evaluate(el => el.matches(':modal')), '训练必须在模态覆盖层内');
  check(await input.inputValue() === '卡片切换时保留的草稿', '进入训练不能丢输入');
  check(await page.locator('.exercise-measure-buttons button[aria-pressed="true"]').textContent() === '2', '打开覆盖层不能重置选中小节');
  await input.evaluate(el => el.focus());
  check(await overlay.evaluate(el => el.contains(document.activeElement)), '覆盖层隔离背景焦点');
  await overlay.evaluate(el => el.focus());
  await page.keyboard.press('l');
  await overlay.getByRole('button', { name: '停止', exact: true }).waitFor();
  await overlay.evaluate(el => el.focus());
  await page.keyboard.press('s');
  await overlay.getByRole('button', { name: '击拍练习', exact: true }).waitFor();
  await page.keyboard.press('h');
  await overlay.getByRole('button', { name: '停止', exact: true }).waitFor();
  check(await overlay.evaluate(el => !el.dispatchEvent(new KeyboardEvent('keydown', { code: 'Space', key: ' ', bubbles: true, cancelable: true }))), '模态训练接收空格击拍');
  await closePractice();
  await page.waitForFunction(() => window.practiceAudioContexts.length > 0 && window.practiceAudioContexts.every(context => context.state === 'closed'));
  check(Math.abs(await page.locator('.assistant-messages').evaluate(el => el.scrollTop) - originalScroll) < 2, '原对话滚动位置保留');
  check(await page.evaluate(() => document.activeElement?.textContent?.includes('开始击拍')), '关闭后恢复卡片焦点');
  check(await page.evaluate(() => document.body.style.overflow) !== 'hidden', '关闭后恢复背景滚动');
  check(await input.inputValue() === '卡片切换时保留的草稿', '关闭后保留原草稿');

  // 请求等待期间切换两种布局，再放行响应，检查没有取消或创建第二个会话。
  deferResponse = true;
  await input.fill('简单一点');
  await page.getByRole('button', { name: '发送', exact: true }).click();
  await page.getByRole('button', { name: '停止生成', exact: true }).waitFor();
  await practice.click();
  await page.locator('.practice-hub').waitFor();
  if (await page.getByRole('button', { name: '打开 AI 助手' }).isVisible()) await page.getByRole('button', { name: '打开 AI 助手' }).click();
  check(await page.getByRole('button', { name: '停止生成', exact: true }).isVisible(), '切换页面不能中止生成');
  await home.click();
  check(typeof releaseResponse === 'function', '延迟请求应已到达');
  releaseResponse();
  await page.getByRole('button', { name: '发送', exact: true }).waitFor();
  check(created === 1 && submissions.length === 2, '跨页面多轮应复用一个会话');
  check(await card.count() === 1, '切换布局不能复制卡片');

  // 切到自定义练习后，助手卡片仍能填入编辑器。
  await practice.click();
  await page.locator('.practice-hub a[href="/custom"]').click();
  await page.getByRole('link', { name: /新建练习/ }).click();
  await panel.getByRole('button', { name: '放入编辑器' }).click();
  check(await page.getByRole('textbox', { name: '练习名称' }).inputValue() === exercise.title, '侧栏应继续支持应用到编辑器');

  // 缩到手机尺寸后成为真正模态框，焦点不能进入背后的页面。
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole('dialog', { name: '节奏助手' }).waitFor();
  check(await panel.evaluate(el => el.matches(':modal')), '窄屏必须模态展示');
  await page.evaluate(() => document.getElementById('main-content').focus());
  check(await panel.evaluate(el => el.contains(document.activeElement)), '模态框应阻止背景获得焦点');
  check(await page.evaluate(() => document.body.style.overflow) === 'hidden', '覆盖层应锁住背景滚动');
  await input.fill('手机草稿');
  await input.press('Escape');
  await panel.waitFor({ state: 'hidden' });
  await page.waitForFunction(() => document.activeElement?.getAttribute('aria-label') === '打开 AI 助手');
  await page.getByRole('button', { name: '打开 AI 助手' }).click();
  await page.waitForFunction(() => document.activeElement?.id === 'assistant-input');
  check(await input.inputValue() === '手机草稿', '窄屏重新打开应保留输入');
  await panel.getByRole('button', { name: '开始击拍', exact: true }).click();
  await overlay.getByRole('region', { name: '击拍训练区' }).waitFor();
  check(new URL(page.url()).pathname.includes('/custom/'), '窄屏训练保留来源页');
  check(await overlay.evaluate(el => el.matches(':modal') && el.clientWidth <= innerWidth), '窄屏训练全屏且不溢出');
  await page.keyboard.press('Escape');
  await overlay.waitFor({ state: 'detached' });
  check(await panel.evaluate(el => el.matches(':modal')), '关闭训练后保留原来的模态助手');
  check(await page.evaluate(() => document.body.style.overflow) === 'hidden', '下层助手仍需锁住背景滚动');
  await page.getByRole('button', { name: '收起助手', exact: true }).click();
  await panel.waitFor({ state: 'hidden' });
  await page.getByRole('button', { name: '打开导航菜单' }).click();
  await page.getByRole('dialog', { name: '导航菜单' }).getByRole('link', { name: '节奏助手', exact: true }).click();
  await page.getByRole('dialog', { name: '离开编辑页' }).getByRole('button', { name: '离开', exact: true }).click();
  await input.waitFor();
  check(!await panel.evaluate(el => el.matches(':modal')), '回到首页应该恢复普通主区域');
  check(await input.inputValue() === '手机草稿', '手机返回首页应保留输入');
  check(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), '手机首页不能横向溢出');
  // 听写练习中查看答案后，返回助手卡片仍应展示答案。
  await page.setViewportSize({ width: 1440, height: 1000 });
  deferResponse = false;
  exercise.mode = 'dictation'; exercise.title = '听写覆盖层测试';
  await page.getByRole('button', { name: '新对话', exact: true }).click();
  await input.fill('给我一道听写题');
  await page.getByRole('button', { name: '发送', exact: true }).click();
  await panel.getByRole('button', { name: '开始听写', exact: true }).click();
  await overlay.getByRole('region', { name: '节奏听写区' }).waitFor();
  check(new URL(page.url()).pathname === '/', '听写保留首页');
  await overlay.getByRole('button', { name: '查看答案', exact: true }).click();
  await closePractice();
  await panel.getByRole('button', { name: '收起答案', expanded: true }).waitFor();
  // 页面试听、卡片试听和覆盖层共享播放所有权；关闭覆盖层不恢复后台播放。
  await practice.click();
  await page.locator('.practice-hub a[href="/preset"]').click();
  await page.locator('a[href="/preset/basic-values-01"]').first().click();
  if (await page.getByRole('button', { name: '打开 AI 助手' }).isVisible()) await page.getByRole('button', { name: '打开 AI 助手' }).click();
  const background = page.locator('section[aria-label="击拍训练区"]');
  await background.getByRole('button', { name: '试听', exact: true }).click();
  await background.getByRole('button', { name: '停止', exact: true }).waitFor();
  await panel.getByRole('button', { name: '试听', exact: true }).click();
  await background.getByRole('button', { name: '试听', exact: true }).waitFor();
  await panel.getByRole('button', { name: '停止试听', exact: true }).waitFor();
  await background.getByRole('button', { name: '试听', exact: true }).click();
  await panel.getByRole('button', { name: '试听', exact: true }).waitFor();
  await background.getByRole('button', { name: '停止', exact: true }).waitFor();
  await panel.getByRole('button', { name: '开始听写', exact: true }).click();
  await overlay.getByRole('region', { name: '节奏听写区' }).waitFor();
  check(await background.getByRole('button', { name: '试听', exact: true, includeHidden: true }).count() === 1, '打开覆盖层停止后台试听');
  await overlay.getByRole('button', { name: '播放题目', exact: true }).click();
  await overlay.getByRole('button', { name: '停止', exact: true }).waitFor();
  await closePractice();
  check(await background.getByRole('button', { name: '试听', exact: true }).isVisible(), '关闭覆盖层不自动恢复后台');
  const attemptCount = () => page.evaluate(async () => {
    const data = await (await fetch("/api/local-data/records?page_size=100")).json();
    return data.records.filter(record => record.exerciseId === 'basic-values-01' && record.mode === 'tapping')
      .reduce((sum, record) => sum + record.attemptCount, 0);
  });
  const beforeAttempts = await attemptCount();
  // 预备拍中断不写入训练记录。
  await background.getByRole('button', { name: '击拍练习', exact: true }).click();
  await background.locator('.trainer-countdown').waitFor();
  await panel.getByRole('button', { name: '试听', exact: true }).click();
  await background.getByRole('button', { name: '击拍练习', exact: true }).waitFor();
  check(await attemptCount() === beforeAttempts, '预备拍取消不新增记录');
  await panel.getByRole('button', { name: '停止试听', exact: true }).click();
  // 正式击拍中断沿用手动停止规则，恰好记录一次未通过。
  await background.getByRole('button', { name: '击拍练习', exact: true }).click();
  await background.locator('.trainer-countdown').waitFor();
  await background.locator('.trainer-countdown').waitFor({ state: 'detached' });
  const savedAttempt = page.waitForResponse(response => response.request().method() === 'POST'
    && /\/api\/local-data\/records(\/[^/]+\/attempts)?$/.test(new URL(response.url()).pathname));
  await panel.getByRole('button', { name: '试听', exact: true }).click();
  await background.getByRole('button', { name: '击拍练习', exact: true }).waitFor();
  check((await savedAttempt).ok(), '中断的击拍结果应成功保存');
  check(await attemptCount() === beforeAttempts + 1, '正式训练中断只记录一次');
  check(await page.evaluate(async () => {
    const data = await (await fetch("/api/local-data/records?page_size=100")).json();
    const record = data.records.find(record => record.exerciseId === 'basic-values-01' && record.mode === 'tapping');
    const details = await (await fetch('/api/local-data/records/'+record.id)).json();
    return details.attempts.at(-1).passed === false;
  }), '中断轮次不能被记录为通过');
  await panel.getByRole('button', { name: '停止试听', exact: true }).click();
  check(errors.length === 0, `浏览器异常：${errors.join('; ')}`);
  console.log('PASS: 助手布局交互回归');
  return { passed: true, sessionsCreated: created, messagesSent: submissions.length,
    checks: '首页/侧栏/训练/编辑器/窄屏切换、草稿和卡片状态、等待中的请求、模态焦点与滚动隔离' };
}
