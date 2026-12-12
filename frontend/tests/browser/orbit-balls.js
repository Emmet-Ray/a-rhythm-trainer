// Isolated Vite origin. Compare settled canvas pixels across reloads, with and without local songs.
async page => {
  const origin = new URL(page.url()).origin;
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.route(url => url.pathname.startsWith('/api/'), route => {
    const path = new URL(route.request().url()).pathname;
    return route.fulfill({ json: path.includes('sessions') ? [] : path.includes('model-connections')
      ? { provider: 'deepseek', deepseek: { configured: true, models: ['deepseek-chat'] }, chatgpt: { configured: false, models: [] } }
      : { status: 'ready', message: '' } });
  });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto(origin + '/game');
  const custom = await page.evaluate(async () => {
    const { gameLevels } = await import('/src/game/catalog.ts');
    return gameLevels.find(level => level.visualTheme?.ballAppearance?.warm)?.id;
  });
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
  const level = await render(custom ?? 'quarter');
  await settings('经典');
  const classic = await render(custom ?? 'quarter');
  if (classic.equals(level) === Boolean(custom)) throw Error('Classic override or legacy fallback failed');
  const plain = await render('quarter');
  await settings('高对比度');
  const contrast = await render(custom ?? 'quarter');
  if (contrast.equals(classic) || contrast.equals(level) || plain.equals(await render('quarter'))) throw Error('Missing high-contrast override');
  await settings();
  if (!level.equals(await render(custom ?? 'quarter'))) throw Error('Reset did not restore level art');
  if (errors.length) throw Error(errors.join('\n'));
  return { passed: true, custom, fallback: 'quarter' };
}
