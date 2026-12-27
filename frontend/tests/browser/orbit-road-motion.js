// Isolated Vite origin. Freeze the first beat and translate the camera one CSS pixel at a time.
async page => {
  const origin = new URL(page.url()).origin;
  await page.route(url=>url.pathname.startsWith('/api/'),route=>{
    const path=new URL(route.request().url()).pathname;
    return route.fulfill({json:path.includes('sessions')?[]:path.includes('model-connections')?{deepseek: { name: 'DeepSeek', auth: 'api_key', configured:true,models:[{id:'deepseek-chat',name:'DeepSeek'}]},chatgpt: { name: 'ChatGPT', auth: 'oauth', configured:false,models:[]}}:{status:'ready',message:''}});
  });
  await page.setViewportSize({ width: 1676, height: 900 });
  await page.addInitScript(() => performance.setResourceTimingBufferSize(2000));
  await page.goto(origin + '/game/quarter');
  await page.waitForFunction(() => document.querySelector('.orbit-start')?.disabled === false);
  await page.evaluate(async () => {
    const module = performance.getEntriesByType('resource').find(r => new URL(r.name).pathname.endsWith('/OrbitRoad.ts'));
    const { OrbitRoad } = await import(module.name);
    const original = OrbitRoad.prototype.draw;
    window.roadDraws = 0;
    OrbitRoad.prototype.draw = function(...args) {
      window.roadDraws++;
      return original.apply(this, args);
    };
    window.restoreRoad = () => { OrbitRoad.prototype.draw = original; };
  });
  try {
    await page.setViewportSize({ width: 1380, height: 800 });
    await page.waitForFunction(() => window.roadDraws > 0);
    await page.evaluate(async () => {
      const frame = () => new Promise(resolve => requestAnimationFrame(resolve));
      await frame(); await frame();
      const draws = window.roadDraws;
      for (let index = 0; index < 8; index++) await frame();
      if (window.roadDraws !== draws) throw Error('静止画面仍在重复生成道路');
    });
  } finally {
    await page.evaluate(() => window.restoreRoad());
  }
  await page.setViewportSize({ width: 1676, height: 900 });
  const spacing = await page.evaluate(async () => {
    // Reuse the mounted module, including the Vite hot-update query string.
    const module = performance.getEntriesByType('resource').find(r => new URL(r.name).pathname.endsWith('/OrbitMapView.ts'));
    const { OrbitMapView } = await import(module.name);
    const { createOrbitMapCamera } = await import('/src/game/rendering/OrbitMapCamera.ts');
    const { createLevelTrack } = await import('/src/game/core/GameLevel.ts');
    const { quarter } = await import('/src/game-content/levels/quarter/index.ts');
    const { width, height } = document.querySelector('.orbit-canvas').getBoundingClientRect();
    const camera = createOrbitMapCamera(createLevelTrack(quarter));
    const draw = OrbitMapView.prototype.draw;
    window.restoreDraw = () => { OrbitMapView.prototype.draw = draw; };
    window.testBeat = 0;
    OrbitMapView.prototype.draw = function(frame) {
      return draw.call(this, { ...frame, timeMs: window.testBeat * frame.beatMs });
    };
    return camera(0, 1, width, height).spacing;
  });
  try {
    // The future road is opaque. Its seams should translate rigidly even between grid boundaries.
    const canvas = page.locator('.orbit-canvas');
    const bounds = await canvas.boundingBox();
    const frames = [];
    for (const dx of [0, 1, 2, 3, 4]) {
      await page.evaluate(beat => new Promise(resolve => {
        window.testBeat = beat;
        requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
      }), dx / spacing);
      const png = await page.screenshot({ scale: 'css', clip: {
        x: bounds.x + 960 - dx, y: Math.round(bounds.y + bounds.height * .51) - 18, width: 320, height: 36,
      } });
      frames.push(png);
    }
    if (frames.slice(1).some(frame => !frame.equals(frames[0]))) throw Error('道路横缝没有随镜头逐像素平移');
  } finally {
    await page.evaluate(() => window.restoreDraw());
  }
  return 'Road translated rigidly through a full pixel grid cell';
}
