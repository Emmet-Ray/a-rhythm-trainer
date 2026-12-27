// playwright-cli run-code --filename；使用模拟供应商和会话，不读取真实凭证
async (page) => {
  const origin = new URL(page.url()).origin;
  await page.evaluate(() => localStorage.removeItem("rhythm:assistant-model:v1"));
  const state = { deepseek: { name: 'DeepSeek', auth: 'api_key', configured: false, models: [] },
    extra: { name: '测试服务', auth: 'api_key', configured: false, models: [] },
    chatgpt: { name: 'ChatGPT', auth: 'oauth', configured: true, account: 'test@example.com', models: [{ id: 'gpt-test', name: 'GPT Test' }] } };
  const writes = [];
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.route('**/api/assistant/sessions**', async route => {
    const request = route.request(), path = new URL(request.url()).pathname;
    if (request.method() !== 'GET') writes.push(path);
    return route.fulfill({ json: { sessions: [], total: 0 } });
  });
  const refreshes = [];
  await page.route('**/api/model-connections**', async route => {
    const request = route.request(), path = new URL(request.url()).pathname;
    if (path.endsWith('/models')) {
      refreshes.push(path);
      if (refreshes.length === 1) return route.fulfill({ status: 400, json: { detail: '目录更新失败' } });
      state.chatgpt.models = [{ id: 'gpt-other', name: 'GPT Other' }];
    }
    if (path.endsWith('/extra/key')) {
      const configured = request.method() === 'PUT' && request.postDataJSON().key === 'extra-test-key';
      state.extra = { ...state.extra, configured, models: configured ? [{ id: 'other', name: 'Extra Model' }] : [] };
    }
    if (path.endsWith('/deepseek/key') && request.method() === 'PUT') {
      if (request.postDataJSON().key === 'invalid') return route.fulfill({ status: 400, json: { detail: 'API Key 无效' } });
      state.deepseek = { ...state.deepseek, configured: true, models: [{ id: 'deepseek-test', name: 'DeepSeek Test' }] };
    }
    return route.fulfill({ json: state });
  });
  await page.goto(origin + '/settings?category=models');
  await page.getByRole('button', { name: '配置 测试服务', exact: true }).click();
  await page.getByLabel('API Key', { exact: true }).fill('extra-test-key');
  await page.getByRole('button', { name: '保存', exact: true }).click();
  await page.getByRole('button', { name: '管理 测试服务', exact: true }).waitFor();
  await page.getByRole('button', { name: '配置 DeepSeek', exact: true }).click();
  await page.getByLabel('API Key', { exact: true }).fill('invalid');
  await page.getByRole('button', { name: '保存', exact: true }).click();
  await page.getByText('API Key 无效', { exact: true }).waitFor();
  await page.getByLabel('API Key', { exact: true }).fill('test-only-key');
  await page.getByRole('button', { name: '保存', exact: true }).click();
  await page.getByRole('button', { name: '管理 DeepSeek', exact: true }).waitFor();
  if (await page.getByRole('textbox').count()) throw new Error('configured key field should be collapsed');
  if (await page.getByRole('radio').count()) throw new Error('connections must not be mutually exclusive');
  if (await page.getByRole('button', { name: '使用此模型' }).count()) throw new Error('model selection belongs in conversation');
  await page.getByRole('link', { name: '节奏助手', exact: true }).click();
  await page.getByRole('button', { name: '选择模型', exact: true }).click();
  const search = page.getByRole('combobox', { name: '模型', exact: true });
  await page.getByRole('option', { name: 'Extra Model', exact: true }).waitFor();
  await search.fill('DeepSeek');
  await search.press('Enter');
  await page.getByRole('dialog', { name: '选择模型', exact: true }).waitFor({ state: 'hidden' });
  await page.getByRole('button', { name: 'DeepSeek Test', exact: true }).waitFor();
  await page.getByRole('button', { name: 'DeepSeek Test', exact: true }).click();
  await search.fill('GPT');
  await search.press('Enter');
  await page.getByRole('dialog', { name: '选择模型', exact: true }).waitFor({ state: 'hidden' });
  await page.getByRole('button', { name: 'GPT Test', exact: true }).waitFor();
  if (writes.length) throw Error('选模时提前写入会话');
  await page.setViewportSize({ width: 390, height: 844 });
  if (await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)) throw new Error('mobile horizontal overflow');
  if (errors.length) throw new Error(errors.join('\n'));
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.reload();
  await page.getByRole('button', { name: 'GPT Test', exact: true }).waitFor();
  if (refreshes.length) throw Error('查看或选择模型触发了自动刷新');
  await page.goto(origin + '/settings?category=models&provider=chatgpt&authorization=success');
  await page.getByRole('button', { name: '管理 ChatGPT' }).click();
  const refresh = page.getByRole('button', { name: '刷新模型列表' });
  await refresh.click();
  await page.getByText('目录更新失败').waitFor();
  await refresh.click();
  await page.getByRole('dialog', {name: 'ChatGPT'}).waitFor({state: 'hidden'});
  await page.getByRole('link', {name:'节奏助手', exact:true}).click();
  await page.getByRole('button', {name:'选择模型',exact:true}).click();
  await page.getByRole('option', {name:'GPT Other'}).waitFor();
  if (refreshes.length !== 2 || refreshes.some(p => p !== '/api/model-connections/chatgpt/models')) throw Error('刷新范围异常');
  if (errors.length) throw new Error(errors.join('\n'));
  return '连接、手动刷新、失败重试、本地偏好和失效选择通过';
}
