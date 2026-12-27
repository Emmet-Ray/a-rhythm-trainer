async page => {
  const check = (value, message) => { if (!value) throw Error(message); };
  const origin = new URL(page.url()).origin;
  for (const width of [320, 390, 768, 1024]) {
    await page.setViewportSize({ width, height: 850 });
    for (const path of ['/custom/tapping/new', '/random/tapping', '/random/dictation']) {
      await page.goto(origin + path);
      if (path.includes('custom')) await page.getByRole('textbox', {name: '练习名称', exact: true}).waitFor();
      else {
        const trigger = page.getByRole('button', {name: '生成设置', exact: true});
        await trigger.click();
        const drawer = page.locator('.random-settings-drawer');
        check(await drawer.evaluate(e => e.scrollWidth <= e.clientWidth), '设置抽屉不横向溢出');
        await page.keyboard.press('Escape');
        check(await trigger.evaluate(e => e === document.activeElement), '关闭设置返回入口');
      }
      check(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${width} ${path} 横向溢出`);
    }
  }
  return {passed: true};
}
