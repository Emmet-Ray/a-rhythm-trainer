async page => {
  await page.unrouteAll({ behavior: 'ignoreErrors' });
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  const origin = new URL(page.url()).origin;
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(origin);
  const settle = locator => locator.evaluate(async element => { await Promise.all(element.getAnimations().map(a => a.finished.catch(() => {}))); });
  await page.locator('.practice-hub a[href="/random"]').click();
  await page.getByRole('button', { name: '生成设置', exact: true }).click();
  const drawer = page.locator('.random-settings-drawer');
  await settle(drawer);
  await page.getByRole('button', { name: '关闭生成设置' }).click();
  await drawer.waitFor({ state: 'hidden' });
  if (!await page.getByRole('button', { name: '生成设置', exact: true }).evaluate(e => e === document.activeElement)) throw new Error('drawer focus not restored');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole('button', { name: '打开导航菜单' }).click();
  if (await page.locator('#site-menu').evaluate(e => e.getAnimations().length)) throw new Error('reduced motion animates menu');
  await page.getByRole('button', { name: '关闭导航菜单' }).click();
  await page.locator('#site-menu').waitFor({ state: 'hidden' });
  if (errors.length) throw new Error(errors.join('\n'));
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.unrouteAll({ behavior: 'ignoreErrors' });
  return 'menu, drawer, focus and reduced motion passed';
}
