async page => {
  const origin = new URL(page.url()).origin;
  const check = (value, message) => { if (!value) throw Error(message); };
  await page.unrouteAll({ behavior: 'ignoreErrors' });
  await page.setViewportSize({ width: 1440, height: 900 });
  const dialog = title => page.getByRole('dialog', { name: title, exact: true });
  await page.goto(origin + '/custom/tapping/new');
  await page.getByRole('textbox', { name: '练习名称', exact: true }).fill('草稿');
  await page.getByRole('button', { name: '跳到小节 2', exact: true }).click();
  await page.getByRole('button', { name: '四分音符', exact: true }).click();
  await page.getByRole('button', { name: /删除.*小节|减少小节/ }).click();
  const deletion = dialog('删除第 2 小节');
  await deletion.getByRole('button', { name: '取消', exact: true }).click();
  await deletion.waitFor({ state: 'detached' });
  check(await page.getByRole('button', { name: '跳到小节 2', exact: true }).count() === 1, '取消删除仍移除小节');
  await page.getByRole('button', { name: /删除.*小节|减少小节/ }).click();
  await deletion.getByRole('button', { name: '删除', exact: true }).click();
  check(await page.getByRole('button', { name: '跳到小节 2', exact: true }).count() === 0, '确认未删除小节');
  await page.getByRole('link', { name: '关于', exact: true }).click();
  const leave = dialog('离开编辑页');
  await leave.waitFor();
  await page.setViewportSize({ width: 390, height: 844 });
  const box = await leave.boundingBox();
  check(box.x >= 0 && box.x + box.width <= 390, '窄屏弹窗溢出');
  await page.waitForTimeout(220); // 等待浮层进入动效完成后检查画面。
  await page.screenshot({ path: 'output/playwright/unified-confirm-mobile.png' });
  await leave.getByRole('button', { name: '取消', exact: true }).click();
  await leave.waitFor({ state: 'detached' });
  check(await page.getByRole('textbox', { name: '练习名称', exact: true }).inputValue() === '草稿', '取消离开丢失草稿');
  await page.getByRole('button', { name: '取消', exact: true }).click();
  await dialog('放弃修改').getByRole('button', { name: '放弃', exact: true }).click();
  await page.getByRole('heading', { name: '自定义练习', exact: true }).waitFor();
  check(await page.locator('.app-dialog').count() === 0, '取消新建重复确认');
  return '删除小节、未保存离开与窄屏通过';
}
