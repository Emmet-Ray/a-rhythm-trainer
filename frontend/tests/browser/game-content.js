// Isolated origin and mocked API; all registered content must load in the real renderer.
async page => {
  const origin = new URL(page.url()).origin, errors = [], missing = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('response', response => { if (response.url().includes('/assets/game/') && !response.ok()) missing.push(response.url()); });
  await page.route(url => url.pathname.startsWith('/api/'), route => route.fulfill({ json:
    route.request().url().includes('sessions') ? [] : route.request().url().includes('model-connections') ?
      { provider: 'deepseek', deepseek: { configured: true, models: ['deepseek-chat'] }, chatgpt: { configured: false, models: [] } } :
      { status: 'ready', message: '' } }));
  await page.goto(origin + '/game');
  const search = page.getByRole('searchbox', { name: '搜索歌名' });
  const song = page.getByRole('link', { name: '开始微光', exact: true });
  await search.fill('　微　');
  await song.waitFor();
  await search.fill('没有这首歌1234');
  await page.getByText('没有找到匹配的曲目', { exact: true }).waitFor();
  if (await song.count()) throw Error('Non-matching song remains in the catalog');
  await page.getByRole('button', { name: '基础节奏', exact: true }).click();
  await search.waitFor({ state: 'hidden' });
  await page.getByRole('button', { name: '曲目', exact: true }).click();
  await page.getByRole('button', { name: '清除歌名搜索' }).click();
  await song.waitFor();
  if (await search.inputValue() !== '' || !await search.evaluate(input => document.activeElement === input)) {
    throw Error('Clearing song search did not restore the input and focus');
  }
  const content = await page.evaluate(async () => {
    const { gameLevels, orbitThemes, gameImages, DEFAULT_ORBIT_THEME } = await import('/src/game/catalog.ts');
    const { soundFontBanks } = await import('/src/game/catalog.ts');
    for (const url of [...gameImages.map(image => image.url), ...soundFontBanks.map(sample => sample.file)]) {
      const response = await fetch(url);
      if (!response.ok || !(await response.arrayBuffer()).byteLength) throw Error('Missing content: ' + url);
    }
    return { levels: gameLevels.map(level => ({
      id: level.id, title: level.title, versionLabel: level.versionLabel, theme: level.visualTheme?.id ?? DEFAULT_ORBIT_THEME,
      model: level.category !== 'rhythm' ? level.creatorModel : undefined,
    })),
      songCount: gameLevels.filter(level => level.category !== 'rhythm').length, themes: orbitThemes.map(theme => theme.id) };
  });
  const ready = () => page.waitForFunction(() => document.querySelector('.orbit-start')?.disabled === false);
  await page.setViewportSize({ width: 1440, height: 1000 });
  const pager = page.getByRole('navigation', { name: '曲目分页' });
  const songCards = page.getByRole('region', { name: '曲目', exact: true }).getByRole('link');
  await song.hover();
  const frameInsets = await song.evaluate(async card => {
    await Promise.all(card.getAnimations().map(animation => animation.finished));
    const frame = card.getBoundingClientRect();
    const cover = card.querySelector('.orbit-level-art').getBoundingClientRect();
    const text = card.querySelector('.orbit-level-description').getBoundingClientRect();
    return [cover.top - frame.top, cover.left - frame.left, frame.right - cover.right, frame.bottom - text.bottom];
  });
  if (Math.min(...frameInsets) <= 0 || Math.max(...frameInsets) - Math.min(...frameInsets) > 1) {
    throw Error('Hover background has unequal insets around the song card');
  }
  const songsPerPage = 15;
  const totalPages = Math.ceil(content.songCount / songsPerPage);
  if (await songCards.count() !== Math.min(songsPerPage, content.songCount)) throw Error('Wrong first-page size');
  if (totalPages > 1) {
    const firstSong = await songCards.first().getAttribute('href');
    await pager.getByRole('button', { name: '下一页' }).click();
    const secondPageSong = songCards.first();
    await page.waitForFunction(() => window.scrollY === 0);
    if (await songCards.count() !== Math.min(songsPerPage, content.songCount - songsPerPage) ||
        await secondPageSong.getAttribute('href') === firstSong) throw Error('Second page shows the wrong songs');
    await secondPageSong.click();
    await page.getByRole('link', { name: '关卡列表' }).click();
    await pager.getByText(`2 / ${totalPages}`, { exact: true }).waitFor();
    await search.fill('微');
    await song.waitFor();
    await pager.waitFor({ state: 'hidden' });
    await page.getByRole('button', { name: '清除歌名搜索' }).click();
    await pager.getByText(`1 / ${totalPages}`, { exact: true }).waitFor();
  } else if (await pager.count()) {
    throw Error('Single-page song catalog shows pagination');
  }
  const models = [...new Set(content.levels.map(level => level.model).filter(Boolean))];
  const filter = page.getByRole('combobox', { name: '创作模型' });
  const chooseModel = async name => {
    await filter.click();
    await page.getByRole('option', { name, exact: true }).click();
  };
  const toolbar = () => page.locator('.orbit-catalog-toolbar').evaluate(bar =>
    [...bar.children, ...bar.querySelector('.orbit-song-tools').children].map(child => {
      const { x, y, width, height } = child.getBoundingClientRect();
      return [x, y, width, height];
    }));
  const initial = await toolbar();
  for (const model of models) {
    await chooseModel(model);
    const expected = content.levels.filter(level => level.model === model);
    const links = await songCards.evaluateAll(cards => cards.map(card => card.getAttribute('href')));
    if (links.join() !== expected.slice(0, songsPerPage).map(level => '/game/' + level.id).join()) {
      throw Error('Incorrect first page after filtering by ' + model);
    }
    if (JSON.stringify(await toolbar()) !== JSON.stringify(initial)) throw Error('Model selection moved the toolbar');
    if (totalPages > 1 && expected.length <= songsPerPage) {
      await pager.getByText('1 / 1', { exact: true }).waitFor();
      if (await pager.locator('button:disabled').count() !== 2) throw Error('Single-page arrows should be disabled');
    }
    await search.fill(expected[0].title);
    await songCards.first().waitFor();
    if (await songCards.evaluateAll((cards, allowed) => cards.some(card =>
      !allowed.includes(card.getAttribute('href'))), expected.map(level => '/game/' + level.id))) {
      throw Error('Title search ignored the selected model');
    }
    await page.getByRole('button', { name: '清除歌名搜索' }).click();
  }
  if (models.length) {
    await songCards.first().click();
    await page.getByRole('link', { name: '关卡列表' }).click();
    if (await filter.textContent() !== models.at(-1)) throw Error('Returning from a song lost the selected model');
    await page.getByRole('button', { name: '基础节奏', exact: true }).click();
    await filter.waitFor({ state: 'hidden' });
    await page.getByRole('button', { name: '曲目', exact: true }).click();
    if (await filter.textContent() !== models.at(-1)) throw Error('Category change lost the selected model');
    await chooseModel('全部模型');
    await song.waitFor();
  }
  for (const level of content.levels.filter(level => level.versionLabel)) {
    await search.fill(level.title);
    const card = page.locator(`.orbit-level-link[href="/game/${level.id}"]`);
    if (await card.locator('h3').textContent() !== level.title) throw Error('Incorrect card title: ' + level.id);
  }
  for (const level of content.levels) {
    await page.goto(origin + '/game/' + level.id); await ready();
    if (level.versionLabel) {
      if (await page.locator('#orbit-heading').textContent() !== level.title) throw Error('Incorrect title: ' + level.id);
      await page.getByRole('button', { name: '练习设置', exact: true }).click();
      if (!(await page.locator('.orbit-about').innerText()).includes(level.versionLabel)) throw Error('Missing version: ' + level.id);
      await page.getByRole('button', { name: '取消', exact: true }).click();
    }
    if (await page.locator('.orbit-stage').getAttribute('data-visual-theme') !== level.theme) throw Error('Incorrect default: ' + level.id);
    if (await page.locator('.orbit-canvas canvas').count() !== 1) throw Error('Missing or duplicate canvas: ' + level.id);
  }
  await page.getByRole('button', { name: '练习设置', exact: true }).click();
  if (await page.getByLabel('画面主题', { exact: false }).count()) throw Error('Theme selector remains');
  await page.getByRole('button', {name:'取消',exact:true}).click();
  await page.getByRole('dialog').waitFor({state:'hidden'});
  await page.screenshot({ path: 'output/playwright/game-content-themes.png' });
  if (errors.length || missing.length) throw Error([...errors, ...missing].join('\n'));
  return { passed: true, levels: content.levels.length, themes: content.themes.length, errors, missing };
}
