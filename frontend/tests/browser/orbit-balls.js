// Isolated Vite origin. Compare settled canvas pixels across reloads, with and without local songs.
async page => {
  const origin = new URL(page.url()).origin;
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.route(url => url.pathname.startsWith('/api/'), route => {
    const path = new URL(route.request().url()).pathname;
    return route.fulfill({ json: path.includes('sessions') ? [] : path.includes('model-connections')
      ? { deepseek: { name: 'DeepSeek', auth: 'api_key', configured: true, models: [{id:'deepseek-chat',name:'DeepSeek'}] }, chatgpt: { name: 'ChatGPT', auth: 'oauth', configured: false, models: [] } }
      : { status: 'ready', message: '' } });
  });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto(origin + '/game');
  const custom = 'quarter', fallback = 'glimmer';
  const settings = async mode => {
    await page.goto(origin + '/settings?category=appearance');
    if (mode) await page.getByRole('radio', { name: mode, exact: true }).check();
    else await page.getByRole('button', { name: '恢复默认', exact: true }).click();
    await page.reload();
    if (!await page.getByRole('radio', { name: mode ?? '跟随关卡', exact: true }).isChecked()) throw Error('Lost ball setting');
  };
  const render = async id => {
    await page.goto(origin + '/game/' + id);
    await page.locator('.orbit-start:enabled').waitFor();
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    return page.locator('.orbit-canvas canvas').screenshot();
  };
  await settings();
  const level = await render(custom);
  const defaultLevel = await render(fallback);
  await settings('经典');
  const classic = await render(custom);
  if (classic.equals(level)) throw Error('Missing classic override');
  const plain = await render(fallback);
  if (!plain.equals(defaultLevel)) throw Error('Legacy level did not default to classic');
  await settings('高对比度');
  const contrast = await render(custom);
  if (contrast.equals(classic) || contrast.equals(level) || plain.equals(await render(fallback))) throw Error('Missing high-contrast override');
  await settings();
  if (!level.equals(await render(custom))) throw Error('Reset did not restore level art');
  if (errors.length) throw Error(errors.join('\n'));
  return { passed: true, custom, fallback };
}
