import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createServer } from 'vite';

const server = await createServer({ configFile: false, server: { middlewareMode: true, watch: null, ws: false },
  optimizeDeps: { noDiscovery: true, include: [] } });
const { visualSceneAt } = await server.ssrLoadModule('/src/game/rendering/OrbitBackdrop.ts');
const { GemBallEffects } = await server.ssrLoadModule('/src/game/rendering/OrbitBalls.ts');
const { ballTemplate } = await server.ssrLoadModule('/src/game-content/shared/ballTemplate.ts');
await server.close();

test('选段的背景装饰按原谱小节定位，收尾停在范围边界，减少动态效果时直接换景', () => {
  const timeline = { scenes: [{ measure: 0 }, { measure: 3, transitionMeasures: 2 }] };
  const track = { range: { startMeasure: 3 }, durationBeats: 7, measureStarts: [0, 3, 7] };
  const at = (beat, motion = true) => visualSceneAt(timeline, track, beat, motion);
  assert.equal(at(-1).position, 3);
  assert.equal(at(1.5).position, 3.5);
  assert.equal(at(3).mix, .5);
  assert.equal(at(3, false).mix, 1);
  assert.equal(at(5).position, 4.5);
  assert.equal(at(10).position, 5);
});

test('双球装饰只在精准命中飞出粒子，尾音光晕遵循完整地图终点和原球色', () => {
  const effects = new GemBallEffects(ballTemplate);
  const points = [0, 1, 2, 3].map(x => ({ x: x * 50, y: 0 }));
  function render(changes = {}) {
    const circles = new Map(), pixels = [];
    const g = {
      fillStyle(color) { this.color = color; return this; },
      fillCircle(x) { circles.set(x, this.color); },
      fillRect(x, y) { pixels.push([x, y]); },
    };
    effects.drawDuet(g, {
      points, last: 3, landed: true, pose: { anchor: 1 }, grid: 2, spacing: 50,
      motion: true, hit: { index: 1, at: 0 }, beatMs: 500, visualTimeMs: 150,
      snapshot: { feedback: '' }, ...changes,
    }, { anchorOffset: 2, targets: [0], durationBeats: 4 }, 24);
    return { circles, pixels };
  }
  const normal = render();
  assert.equal(normal.circles.get(100), ballTemplate.primary.L);
  assert.equal(normal.circles.get(150), ballTemplate.warm.L);
  assert.equal(render({ snapshot: { feedback: '准确' } }).pixels.length, normal.pixels.length + 3);
  assert.equal(render({ last: 2 }).circles.size, 0);
  for (const changes of [{ motion: false }, { failed: true }, { visualTimeMs: 2000 }]) {
    assert.deepEqual(render(changes), { circles: new Map(), pixels: [] });
  }
});
