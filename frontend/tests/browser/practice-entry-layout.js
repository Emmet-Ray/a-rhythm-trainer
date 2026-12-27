async (page) => {
  const check = (condition, message) => { if (!condition) throw new Error(message); };
  const origin = new URL(page.url()).origin;
  const switchPractice = async path => {
    await page.getByRole('link', { name: '返回练习', exact: true }).click();
    await page.locator(`.practice-hub a[href="/${path}"]`).click();
  };
  await page.setViewportSize({ width: 1600, height: 1000 });
  await page.goto(origin + '/custom');
  await page.waitForURL('**/custom/tapping');
  await page.getByRole('link', { name: '新建练习', exact: true }).waitFor();
  await page.getByRole('button', { name: '节奏听写', exact: true }).click();
  await page.waitForURL('**/custom/dictation');
  await page.getByRole('link', { name: '新建练习', exact: true }).click();
  await page.waitForURL('**/custom/dictation/new');
  await page.getByRole('link', { name: '题目列表', exact: true }).click();
  await page.waitForURL('**/custom/dictation');
  await switchPractice('random');
  await page.waitForURL('**/random/tapping');
  await page.getByRole('button', { name: '生成设置', exact: true }).waitFor();
  const modes = page.getByRole('group', { name: '训练方式', exact: true });
  await modes.getByRole('button', { name: '节奏听写', exact: true }).click();
  await page.waitForURL('**/random/dictation');
  await page.getByRole('button', { name: '生成设置', exact: true }).click();
  await page.getByRole('button', { name: '关闭生成设置', exact: true }).click();
  await page.getByRole('button', { name: /^换一题/ }).click();
  await switchPractice('custom');
  await page.waitForURL('**/custom/dictation');
  await switchPractice('random');
  await page.waitForURL('**/random/dictation');
  await page.setViewportSize({ width: 390, height: 844 });
  for (const path of ['/random/dictation', '/custom/dictation', '/custom/tapping/new', '/preset', '/settings']) {
    await page.goto(origin + path);
    await page.locator('main h1').waitFor();
    check(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), path + ' 窄屏无横向溢出');
  }
  return { passed: true };
}
