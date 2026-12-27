// 用 playwright-cli run-code --filename 执行；模拟配置状态，不调用模型。
async (page) => {
  await page.evaluate(() => localStorage.setItem('rhythm:assistant-model:v1', JSON.stringify({ provider: 'deepseek', model: 'deepseek-test' })));
  await page.unrouteAll({ behavior: 'ignoreErrors' });
  await page.goto(new URL('/', page.url()).href);
  let configured = false;
  await page.route('**/api/model-connections**', route => route.fulfill({ json: {
    deepseek: { name: 'DeepSeek', auth: 'api_key', configured, models: [{ id: 'deepseek-test', name: 'DeepSeek Test' }] },
    chatgpt: { name: 'ChatGPT', auth: 'oauth', configured: false, models: [] },
  } }));
  let calls = 0;
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.route('**/api/assistant/sessions**', route => {
    if (route.request().method() === 'POST') calls++;
    const record = { id:'past', title:'以前的练习', updated_at:'2026-01-01', unreadable:false };
    return route.fulfill({ json: route.request().url().endsWith('/past')
      ? { ...record, head_id:'head', messages:[{id:'a',role:'assistant',parts:[{type:'text',text:'以前的回答'}]}] }
      : { sessions: [record], total: 1 } });
  });
  await page.reload();
  await page.getByRole('heading', { name: '未配置模型服务' }).waitFor();
  await page.getByRole('link', { name: '模型服务设置' }).waitFor();
  await page.getByRole('button', { name: '以前的练习' }).click();
  await page.getByText('以前的回答').waitFor();
  await page.reload();
  await page.getByText('以前的回答').waitFor();
  if (await page.getByRole('textbox', {name:'向助手提问'}).count()) throw Error('未连接时仍可发送');
  await page.getByRole('button', {name:'新对话',exact:true}).click();
  configured = true;
  await page.evaluate(async () => {
    const { queryClient } = await import('/src/query/queryClient.ts');
    await queryClient.invalidateQueries({ queryKey: ['model-connections'] });
  });
  await page.waitForFunction(() => document.querySelector('#assistant-input') && !document.querySelector('#assistant-input').disabled);
  await page.getByRole('textbox', { name: '向助手提问' }).fill('测试草稿');
  if (!await page.getByRole('button', { name: '发送', exact: true }).isEnabled()) throw new Error('ready send disabled');
  if (calls) throw new Error('status check created session');
  const outage = route => route.fulfill({ status: 503, json: {} });
  await page.route('**/api/model-connections**', outage);
  await page.reload();
  await page.getByRole('heading', { name: '无法连接助手服务' }).waitFor();
  if (await page.getByRole('textbox', { name: '向助手提问' }).count()) throw new Error('failed check rendered input');
  await page.unroute('**/api/model-connections**', outage);
  await page.getByRole('button', { name: '重试', exact: true }).click();
  await page.getByRole('textbox', { name: '向助手提问' }).waitFor();
  if (errors.length) throw new Error(errors.join('\n'));
  return 'unconfigured, recovery, failed check and no paid requests: passed';
}
