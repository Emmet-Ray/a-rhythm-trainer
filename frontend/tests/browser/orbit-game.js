// Run on an isolated Vite origin. API mocked; real audio and Phaser rendering.
async page => {
  const origin = new URL(page.url()).origin;
  const check = (value, message) => { if (!value) throw new Error(message); };
  const bpm = 60;
  const ready = () => page.waitForFunction(() => document.querySelector('.orbit-start')?.disabled === false);
  const resizeStage = async width => {
    await page.setViewportSize({width,height:900});
    await page.waitForFunction(() => {
      const host = document.querySelector('.orbit-canvas'), canvas = host?.querySelector('canvas');
      return canvas && canvas.width === host.clientWidth && canvas.height === host.clientHeight;
    });
  };
  const selectRange = async (first, last, hits) => {
    await ready();
    await page.getByRole('button', {name:'练习设置',exact:true}).click();
    const dialog = page.getByRole('dialog', {name:'练习设置',exact:true});
    await dialog.getByRole('spinbutton', {name:'速度',exact:true}).fill(String(bpm));
    // The UI displays inclusive measure numbers but stores a zero-based half-open range.
    await dialog.getByLabel('起始小节', {exact:true}).selectOption(String(first - 1));
    await dialog.getByLabel('结束小节', {exact:true}).selectOption(String(last));
    await dialog.getByRole('button', {name:'应用设置',exact:true}).click();
    await dialog.waitFor({state:'hidden'});
    await ready(); // Applying a new range rebuilds the Phaser scene.
    await page.getByLabel(`完成 0 / ${hits}`, {exact:true}).waitFor();
  };
  const begin = async (name = '开始游戏') => {
    await page.evaluate(() => { window.orbitSources = []; window.orbitBoundaries = []; });
    await page.getByRole('button', {name,exact:true}).click();
    await page.locator('.orbit-stage[data-phase="count-in"]').waitFor({timeout:30000});
    check(await page.evaluate(bpm => {
      const first = window.orbitBoundaries.at(-1);
      return [4,3,2,1].every(beat => window.orbitSources.some(source =>
        Math.abs(first - source.time - beat * 60 / bpm) < 1e-6));
    }, bpm), 'expected four count-in beats at the selected tempo');
  };
  // Generate the expected subdivisions independently of the level's track.
  const play = async (beats, subdivisions, testFocus = false) => {
    await page.evaluate(async ({beats,subdivisions,bpm,testFocus}) => {
      const first = window.orbitBoundaries.at(-1), context = window.orbitContexts.at(-1);
      const stage = document.querySelector('.orbit-stage');
      if (testFocus) document.activeElement.blur();
      const key = {key:' ',code:'Space',bubbles:true};
      for (let i = 0; i < beats * subdivisions; i++) {
        const at = first + i * 60 / (bpm * subdivisions);
        while (context.currentTime < at + .005) {
          if (stage.dataset.phase === 'failed') throw Error(`failed before hit ${i + 1}`);
          await new Promise(resolve => requestAnimationFrame(resolve));
        }
        // First quarter notes come from the body after focus loss, then from main.
        if (testFocus && i === 4) document.querySelector('#main-content').focus();
        const target = testFocus ? document.activeElement : stage;
        target.dispatchEvent(new KeyboardEvent('keydown', key));
        if (testFocus) stage.dispatchEvent(new KeyboardEvent('keydown', {...key,repeat:true}));
      }
    }, {beats,subdivisions,bpm,testFocus});
    await page.locator('[data-phase="completed"]').waitFor();
    const hits = beats * subdivisions;
    await page.getByLabel(`完成 ${hits} / ${hits}`, {exact:true}).waitFor();
  };
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.route(url => url.pathname.startsWith('/api/'), route => {
    const path = new URL(route.request().url()).pathname;
    let json = { status: 'ready', message: '' };
    if (path.includes('model-connections')) json = { deepseek: { name: 'DeepSeek', auth: 'api_key', configured: true, models: [{id:'deepseek-chat',name:'DeepSeek'}] }, chatgpt: { name: 'ChatGPT', auth: 'oauth', configured: false, models: [] } };
    if (path.includes('sessions')) json = [];
    return route.fulfill({json});
  });
  await page.addInitScript(() => {
    if (window.orbitContexts) return;
    window.orbitContexts = []; window.orbitSources = []; window.orbitBoundaries = [];
    const Native = window.AudioContext;
    window.AudioContext = class extends Native {
      constructor(...args) { super(...args); window.orbitContexts.push(this); }
      createConstantSource() {
        const source = super.createConstantSource(), start = source.start.bind(source);
        source.start = at => { window.orbitBoundaries.push(at); return start(at); };
        return source;
      }
      createBufferSource() {
        const source = super.createBufferSource();
        const entry = { stopped: false, ended: false };
        const start = source.start.bind(source), stop = source.stop.bind(source);
        source.start = (...args) => { entry.time = args[0]; window.orbitSources.push(entry); return start(...args); };
        source.stop = (...args) => { entry.stopped = true; return stop(...args); };
        source.addEventListener('ended', () => { entry.ended = true; });
        return source;
      }
    };
  });
  // Headless audio/performance clocks can drift during an idle count-in. Sample
  // timestamped, ignored preparation input, as the range/music regressions do.
  await page.addInitScript(() => {
    const prepare = () => {
      const context = window.orbitContexts?.at(-1), first = window.orbitBoundaries?.at(-1);
      if (document.querySelector('.orbit-stage[data-phase="count-in"]') && context?.state === 'running' && context.currentTime < first) {
        document.querySelector('.orbit-stage').dispatchEvent(new KeyboardEvent('keydown', {key:' ',code:'Space',bubbles:true}));
      }
      requestAnimationFrame(prepare);
    };
    requestAnimationFrame(prepare);
  });
  const gameRequests = [];
  page.on('request', request => { if (/OrbitGame\.ts|deps\/phaser/.test(request.url())) gameRequests.push(request.url()); });
  await page.setViewportSize({width:1440,height:1000});
  await page.goto(origin + '/game');
  await page.getByRole('button',{name:/基础节奏/}).click();
  await page.getByRole('link', {name:'开始均匀四分',exact:true}).waitFor();
  check(await page.locator('.orbit-canvas canvas').count() === 0, 'list created a game canvas');
  check(gameRequests.length === 0, 'list loaded Phaser');
  await page.screenshot({path:'output/playwright/game-levels.png'});
  await page.getByRole('link', {name:'开始均匀四分',exact:true}).click();
  const start = page.getByRole('button', {name:'开始游戏', exact:true});
  await start.waitFor();
  check(new URL(page.url()).pathname === '/game/quarter', 'wrong challenge URL');
  check(await page.getByRole('link', {name:'节奏游戏',exact:true}).getAttribute('aria-current') === 'location', 'game nav not selected in challenge');
  await ready();
  check(await page.locator('.orbit-canvas canvas').count() === 1, 'missing Phaser canvas');
  check(!await page.getByRole('button', {name:'打开 AI 助手', exact:true}).isVisible(), 'assistant obscures game');
  await selectRange(1, 4, 16);
  await page.screenshot({path:'output/playwright/orbit-ready.png'});
  await page.keyboard.press('Tab');
  await start.focus();
  check(await start.evaluate(el => getComputedStyle(el).outlineStyle !== 'none'), 'keyboard button focus must remain visible');
  await begin();
  await page.keyboard.press('Space');
  check(await page.locator('.orbit-stage').evaluate(el => getComputedStyle(el).outlineStyle === 'none'), 'game tap showed stage outline'); // Count-in input is ignored.
  await page.locator('[data-phase="failed"]').waitFor({timeout:10000});
  check(await page.getByRole('heading', {name:'错过了这一拍'}).isVisible(), 'missing immediate failure');
  check(await page.evaluate(() => window.orbitSources.every(s => s.stopped || s.ended)), 'failure left audio running');
  await page.screenshot({path:'output/playwright/orbit-failed.png'});
  await begin('再试一次');
  await play(16, 1, true);
  check(await page.locator('.orbit-stage').evaluate(el => getComputedStyle(el).outlineStyle === 'none'), 'completion left stage outline');
  await page.screenshot({path:'output/playwright/orbit-completed.png'});
  await begin('再来一次');
  await page.keyboard.press('Escape');
  await start.waitFor();
  // A real mouse click after a hit is tolerated; leaving the target unhit still expires it.
  await begin();
  await page.evaluate(async () => {
    const first = window.orbitBoundaries.at(-1);
    const context = window.orbitContexts.at(-1);
    await new Promise(resolve => {
      const frame = () => context.currentTime >= first + .01 ? resolve() : requestAnimationFrame(frame);
      requestAnimationFrame(frame);
    });
    document.activeElement.blur();
  });
  await page.keyboard.press('Space');
  await page.getByRole('region', {name:'节奏游戏区域',exact:true}).click({position:{x:40,y:160}});
  await page.getByText('本目标提前误敲 1 / 3',{exact:true}).waitFor();
  check(await page.getByLabel('完成 1 / 16',{exact:true}).isVisible(),'premature pointer input advanced the target');
  await page.getByRole('heading',{name:'错过了这一拍',exact:true}).waitFor();
  await begin('再试一次');
  await page.getByRole('link', {name:'关卡列表',exact:true}).click();
  await page.getByRole('button',{name:/基础节奏/}).click();
  await page.getByRole('link', {name:'开始均匀四分',exact:true}).waitFor();
  await page.waitForFunction(() => window.orbitContexts.every(c => c.state === 'closed'));
  check(await page.locator('.orbit-canvas canvas').count() === 0, 'old canvas retained');
  await page.getByRole('link', {name:'开始均匀四分',exact:true}).click();
  await start.waitFor();
  await ready();
  check(await page.locator('.orbit-canvas canvas').count() === 1, 're-entry duplicated canvas');
  for (const width of [390, 1440]) {
    await resizeStage(width);
    check(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'horizontal overflow');
    check(await start.isVisible(), 'start not visible');
    await page.screenshot({path:`output/playwright/orbit-${width}.png`});
  }
  await page.goto(origin + '/game/unknown');
  await page.getByRole('heading', {name:'未找到该关卡',exact:true}).waitFor();
  check(await page.locator('.orbit-canvas canvas').count() === 0, 'unknown level mounted game');
  await page.getByRole('link', {name:'关卡列表',exact:true}).click();
  await page.getByRole('button',{name:/基础节奏/}).click();
  await page.getByRole('link', {name:'开始均匀四分',exact:true}).waitFor();
  for (const width of [390,1440]) {
    await page.setViewportSize({width,height:900});
    check(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'list overflow');
    await page.screenshot({path:`output/playwright/game-levels-${width}.png`});
  }
  await page.getByRole('link', {name:'开始四平均',exact:true}).click();
  await selectRange(5, 6, 32);
  await page.evaluate(()=>{document.documentElement.dataset.theme='teal';document.documentElement.dataset.colorMode='dark';});
  for(const width of [390,1440]) {
    await resizeStage(width);
    check(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'sixteenth overflow');
    await page.screenshot({path:`output/playwright/sixteenth-${width}.png`});
  }
  await begin();
  await play(8, 4);
  await page.screenshot({path:'output/playwright/sixteenth-completed.png'});
  await begin('再来一次');
  await page.evaluate(async()=>{
    const first=window.orbitBoundaries.at(-1),context=window.orbitContexts.at(-1);
    await new Promise(resolve=>{const frame=()=>context.currentTime>=first+.005?resolve():requestAnimationFrame(frame);requestAnimationFrame(frame);});
    const stage=document.querySelector('.orbit-stage');
    for(let count=0;count<5;count++)stage.dispatchEvent(new KeyboardEvent('keydown',{key:' ',code:'Space',bubbles:true}));
  });
  await page.locator('[data-phase="failed"]').waitFor();
  await page.getByRole('heading',{name:'提前误敲过多',exact:true}).waitFor();
  check(await page.getByLabel('完成 1 / 32',{exact:true}).isVisible(),'rapid extra tap counted as next target');
  check(await page.evaluate(()=>window.orbitSources.every(s=>s.stopped||s.ended)),'rapid extra tap left audio running');
  await begin('再试一次');
  await page.keyboard.press('Escape');
  await start.waitFor();
  await page.getByRole('link',{name:'关卡列表',exact:true}).click();
  await page.getByRole('button',{name:/基础节奏/}).click();
  await page.getByRole('link',{name:'开始四平均',exact:true}).waitFor();
  await page.waitForFunction(()=>window.orbitContexts.every(c=>c.state==='closed'));
  // One triplet case complements ordinary and dense input; content tests cover all levels.
  await page.getByRole('link',{name:'开始三连音',exact:true}).click();
  await selectRange(5, 6, 24);
  await begin();
  await play(8, 3);
  await page.getByRole('link',{name:'关卡列表',exact:true}).click();
  await page.getByRole('button',{name:/基础节奏/}).click();
  await page.getByRole('link',{name:'开始三连音',exact:true}).waitFor();
  await page.waitForFunction(()=>window.orbitContexts.every(c=>c.state==='closed'));
  check(errors.length === 0, errors.join('\n'));
  return 'Phaser lifecycle, ordinary/dense/triplet playthroughs, ignored held/count-in input, failure/retry, pointer input, Escape, responsive layout and navigation cleanup passed';
}
