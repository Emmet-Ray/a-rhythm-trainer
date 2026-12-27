// 使用 backend/tests/assistant_browser.py 的临时后端，真实路由、存储和 SDK，仅替换模型。
async page => {
  const check = (ok, message) => { if (!ok) throw new Error(message); };
  const instance = await page.request.get(new URL('/api/test/assistant', page.url()).href);
  check(instance.ok() && (await instance.json()).isolated === true, '需要使用 tests.assistant_browser 模拟后端');
  const requests = [];
  page.on('request', req => {
    if (req.url().endsWith('/messages')) requests.push(req.postDataJSON());
  });
  await page.goto(new URL('/', page.url()).href);
  const input = page.getByRole('textbox', { name: '向助手提问' });
  const send = async text => { await input.fill(text); await input.press('Enter'); };
  const ready = () => page.waitForFunction(() => !!document.querySelector('button[aria-label="发送"]'));
  await page.locator('.assistant-model-trigger').click();
  await page.getByRole('option', { name: 'other', exact: true }).click();
  await page.getByRole('dialog', { name: '选择模型' }).waitFor({ state: 'hidden' });
  await send('fail');
  await page.waitForFunction(() => document.querySelector('#assistant-input')?.value === 'fail');
  const first = new URL('/api/assistant/sessions/' + requests[0].id, page.url()).href;
  check((await page.request.get(first)).status() === 404, '首轮失败留下空会话');
  requests.length = 0;
  await send('tool');
  const card = page.getByRole('button', { name: '开始击拍', exact: true });
  await card.waitFor();
  await ready();
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=', 'base64');
  await page.getByLabel('选择图片文件').setInputFiles({ name: 'score.png', mimeType: 'image/png', buffer: png });
  await page.getByRole('button', { name: '预览图片 1', exact: true }).waitFor();
  check(requests[0].modelSelection?.model === 'other' && !requests[0].pydanticAiEntryId, '首轮未提交本地选择');
  await send('第二条');
  const answers = page.getByText('模拟回答', { exact: true });
  await answers.nth(1).waitFor();
  await ready();
  check(!requests[1].modelSelection && requests[1].messages.length === 1 && requests[1].pydanticAiEntryId, '第二轮缺少历史版本或重复提交消息');
  const path = '/api/assistant/sessions/' + requests[0].id;
  const saved = await (await page.request.get(new URL(path, page.url()).href)).json();
  check(saved.messages.length === 4 && saved.messages[2].id === requests[1].messages[0].id, '消息未正确保存');
  check(saved.messages[1].parts.some(p => p.state === 'output-available'), '缺少工具结果');
  check(saved.messages[2].parts.some(p => p.type === 'file' && p.url === 'data:image/png;base64,' + png.toString('base64')), '图片未正确保存');
  await page.reload();
  await card.waitFor();
  await answers.nth(1).waitFor();
  check(saved.model_selection.model === 'other', '首轮模型选择未保存');
  await page.locator('.assistant-model-trigger').click();
  const changed = page.waitForResponse(res => res.url().endsWith('/model') && res.request().method() === 'PUT');
  await page.getByRole('option', { name: 'test', exact: true }).click();
  const result = await (await changed).json();
  check(result.model_selection.model === 'test' && !('messages' in result), '切换模型返回了历史');
  await page.getByRole('dialog', { name: '选择模型' }).waitFor({ state: 'hidden' });
  await send('fail');
  await page.getByText('助手运行失败，请重试。', { exact: true }).waitFor();
  await page.waitForFunction(() => document.querySelector('#assistant-input')?.value === 'fail');
  await send('slow');
  await page.getByText('生成中', { exact: true }).waitFor();
  check(await page.locator('.assistant-model-trigger').isDisabled(), '生成期间可以修改模型');
  await page.getByRole('button', { name: '停止生成' }).click();
  await page.waitForFunction(() => document.querySelector('#assistant-input')?.value === 'slow');
  check(requests.length === 4, '异常后重复发送');
  check(requests.slice(2).every(req => req.pydanticAiEntryId === saved.head_id), '恢复后版本不一致');
  const restored = await (await page.request.get(new URL(path, page.url()).href)).json();
  check(JSON.stringify(restored.messages) === JSON.stringify(saved.messages), '失败或停止改变了正式历史');
  // 即使所有服务都断开，也能从正式历史恢复图片和卡片。
  await page.route('**/api/model-connections', route => route.fulfill({ json: {
    deepseek: { name: 'DeepSeek', auth: 'api_key', configured: false, models: [] },
  } }));
  await page.reload();
  await card.waitFor();
  await page.getByRole('button', { name: '查看图片', exact: true }).waitFor();
  await page.getByRole('link', { name: '模型服务设置' }).waitFor();
  check(!await input.isVisible(), '无连接时仍能发送');
  await card.click();
  await page.getByRole('region', { name: '击拍训练区' }).waitFor();
  check(requests.length === 4, '查看已保存的练习触发模型请求');
  return { passed: true, messages: restored.messages.length };
}
