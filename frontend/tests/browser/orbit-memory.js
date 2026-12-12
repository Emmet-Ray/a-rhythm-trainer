// Isolated Chromium page. Open /game/<id> first to benchmark a specific song.
async page => {
  const url = new URL(page.url());
  if (!url.pathname.startsWith('/game/')) url.pathname = '/game/glimmer';
  const errors = [], samples = [];
  let banks = 0;
  page.on('pageerror', error => errors.push(error.message));
  page.on('request', request => { if (request.url().endsWith('.sf2')) banks++; });
  await page.goto(url.href);
  const ready = () => page.waitForFunction(() => document.querySelector('.orbit-start')?.disabled === false);
  await ready();
  const session = await page.context().newCDPSession(page);
  // Sample the page's own renderer, excluding the browser, GPU and spare renderer processes.
  async function sample(phase) {
    const events = [];
    const collect = ({ value }) => {
      for (const event of value) {
        if (event.name === 'orbit-memory' || event.args?.dumps?.process_totals) events.push(event);
      }
    };
    session.on('Tracing.dataCollected', collect);
    await session.send('Tracing.start', { categories: '-*,blink.user_timing,disabled-by-default-memory-infra' });
    try {
      await page.evaluate(() => { performance.mark('orbit-memory'); });
      await session.send('Tracing.requestMemoryDump', { levelOfDetail: 'light' });
    } finally {
      const complete = new Promise(resolve => session.once('Tracing.tracingComplete', resolve));
      await session.send('Tracing.end');
      await complete;
      session.off('Tracing.dataCollected', collect);
    }
    const pid = events.find(event => event.name === 'orbit-memory')?.pid;
    const totals = events.find(event => event.pid === pid && event.args?.dumps?.process_totals)?.args.dumps.process_totals;
    const bytes = parseInt(totals?.private_footprint_bytes, 16);
    if (!bytes) throw Error('Chromium did not report the renderer private footprint');
    const heap = await session.send('Runtime.getHeapUsage');
    samples.push({ phase, privateMiB: Math.round(bytes / 1048576), heapMiB: Math.round(heap.usedSize / 1048576) });
  }
  const preview = page.locator('.orbit-preview');
  try {
    await sample('ready');
    await preview.click();
    await page.locator('[data-phase="playing"]').waitFor();
    const fps = await page.evaluate(async () => {
      const start = performance.now();
      let frames = 0;
      while (performance.now() - start < 3000) {
        await new Promise(resolve => requestAnimationFrame(resolve));
        frames++;
      }
      return Math.round(1000 * frames / (performance.now() - start));
    });
    await sample('playing');
    await preview.click();
    await ready();
    for (let round = 1; round <= 12; round++) {
      await preview.click();
      await page.locator('[data-phase="count-in"]').waitFor();
      await preview.click();
      await ready();
      if (round % 3 === 0) {
        await page.waitForTimeout(250);
        await sample('stop-' + round);
      }
    }
    if (banks !== 1 || errors.length) throw Error(JSON.stringify({ banks, errors }));
    await page.locator('.orbit-return').click();
    await page.waitForTimeout(1000);
    await sample('catalog');
    return { level: url.pathname, fps, banks, samples };
  } finally {
    await session.detach();
  }
}
