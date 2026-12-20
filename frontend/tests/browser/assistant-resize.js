// playwright-cli run-code --filename; assistant requests are mocked.
async page => {
  await page.unrouteAll({ behavior: 'ignoreErrors' });
  const origin = new URL(page.url()).origin;
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.route('**/api/assistant/status', route => route.fulfill({ json: { status: 'ready', message: '' } }));
  await page.route('**/api/model-connections**', route => route.fulfill({ json: {
    provider: 'deepseek', deepseek: { configured: true, model: 'test', models: [{ id: 'test', name: 'Test', supports_images: true }] },
    chatgpt: { configured: false, models: [] }
  } }));
  await page.route('**/api/assistant/sessions**', route => route.fulfill({ json: { sessions: [], total: 0 } }));
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(origin + '/settings');
  await page.evaluate(() => localStorage.removeItem('rhythm:assistant-width:v1'));
  await page.reload();
  await page.getByRole('heading', { name: '设置', exact: true }).waitFor();
  const open = page.getByRole('button', { name: '打开 AI 助手' });
  const close = page.getByRole('button', { name: '收起助手' });
  const separator = page.getByRole('separator', { name: '调整助手宽度' });
  const input = page.getByRole('textbox', { name: '向助手提问' });
  const width = () => page.locator('#assistant').evaluate(element => element.getBoundingClientRect().width);
  const near = (actual, expected, message) => { if (Math.abs(actual - expected) > 2) throw new Error(`${message}: ${actual} != ${expected}`); };
  const noOverflow = async () => { if (await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)) throw new Error('horizontal overflow'); };
  // 首页必须独占工作区，不能沿用普通页面中已收起助手的零宽度。
  for (let i = 0; i < 8; i++) {
    await page.setViewportSize({ width: i % 2 ? 1920 : 1440, height: 900 });
    await page.getByRole('link', { name: '节奏助手', exact: true }).click();
    await page.waitForFunction(() => {
      const group = document.querySelector('.assistant-workspace');
      return group?.getAttribute('data-home') === 'true'
        && Math.abs(document.querySelector('#assistant').getBoundingClientRect().width - group.getBoundingClientRect().width) < 2
        && document.querySelector('#page').getBoundingClientRect().width < 2;
    });
    await input.waitFor();
    await page.getByRole('link', { name: i % 2 ? '设置' : '练习', exact: true }).click();
    await open.waitFor();
  }
  await page.setViewportSize({ width: 1440, height: 900 });
  await open.click();
  near(await width(), 460, 'initial width');
  await input.fill('切换页面和布局后保留的草稿');
  // Keep the actual DOM node as well as checking its value: no remounts on route/layout changes.
  await input.evaluate(element => { window.originalComposer = element; });
  const checkDraft = async () => {
    if (await input.inputValue() !== '切换页面和布局后保留的草稿' || !await input.evaluate(element => element === window.originalComposer)) throw new Error('composer remounted or draft lost');
  };
  const drag = async delta => {
    const box = await separator.boundingBox();
    await page.mouse.move(box.x + box.width / 2, 200);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width / 2 + delta, 200, { steps: 10 });
    await page.mouse.up();
  };
  await drag(-120);
  const dragged = await width();
  if (dragged < 570) throw new Error('drag did not resize');
  await separator.focus();
  await page.keyboard.press('ArrowLeft');
  const resized = await width();
  if (resized <= dragged) throw new Error('keyboard resize failed');
  near(Number(await page.evaluate(() => localStorage.getItem('rhythm:assistant-width:v1'))), resized, 'saved width');
  await close.click();
  await separator.waitFor({ state: 'hidden' });
  if (await separator.isVisible()) throw new Error('closed separator visible');
  near(await page.locator('#page').evaluate(element => element.getBoundingClientRect().width), 1364, 'closed page expands');
  await page.setViewportSize({ width: 1710, height: 985 });
  await open.click();
  near(await width(), resized, 'reopened width');
  await page.getByRole('link', { name: '节奏助手', exact: true }).click();
  await separator.waitFor({ state: 'hidden' });
  await checkDraft();
  if (await separator.isVisible()) throw new Error('home separator visible');
  await noOverflow();
  await page.getByRole('link', { name: '练习', exact: true }).click();
  await page.locator('.practice-hub').waitFor();
  await page.getByRole('link', { name: '随机练习 按拍号与范围生成新题', exact: true }).click();
  const title = page.getByRole('heading', { name: '随机练习', exact: true });
  await title.waitFor();
  await checkDraft();
  near(await width(), resized, 'route width');
  const checkTitle = async () => {
    if (await title.evaluate(el => el.clientWidth === 0 || el.clientHeight > parseFloat(getComputedStyle(el).lineHeight) + 1)) {
      throw Error('随机练习题名未保持单行');
    }
  };
  await checkTitle();
  await drag(resized - 880);
  near(await width(), 880, 'wide assistant');
  await checkTitle();
  const narrowTitle = await title.boundingBox();
  const actions = await page.getByRole('button', { name: '换一题', exact: true }).boundingBox();
  if (actions.y < narrowTitle.y + narrowTitle.height) throw Error('题目操作未换行');
  await drag(880 - resized);
  await checkDraft();
  await page.setViewportSize({ width: 800, height: 900 });
  await page.waitForFunction(() => !!document.querySelector('.assistant-panel:modal'));
  if (await separator.isVisible()) throw new Error('modal separator visible');
  await checkDraft();
  await page.setViewportSize({ width: 1440, height: 900 });
  await separator.waitFor();
  near(await width(), resized, 'restored desktop width');
  await checkDraft();
  await drag(1000);
  near(await width(), 360, 'assistant minimum');
  await drag(-1000);
  const mainWidth = await page.locator('#page').evaluate(element => element.getBoundingClientRect().width);
  near(mainWidth, 480, 'page minimum');
  await noOverflow();
  const saved = await width();
  await page.reload();
  await open.click();
  near(await width(), saved, 'reload width');
  await page.getByRole('link', { name: '返回练习', exact: true }).click();
  await page.locator('.practice-hub a[href="/preset"]').click();
  await page.locator('.preset-library').waitFor();
  await noOverflow();
  const dialog = await page.locator('.assistant-panel').boundingBox();
  near(dialog.height, 900, 'preset assistant height');
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForFunction(() => !!document.querySelector('.assistant-panel:modal'));
  await noOverflow();
  await close.click();
  await noOverflow();
  if (errors.length) throw new Error(errors.join('\n'));
  await page.unrouteAll({ behavior: 'ignoreErrors' });
  return 'drag, keyboard, limits, persistence, routes, draft identity, home and mobile passed';
}
