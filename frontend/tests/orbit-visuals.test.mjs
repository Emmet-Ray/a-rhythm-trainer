import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createServer } from 'vite';

const server = await createServer({ configFile: false, server: { middlewareMode: true, watch: null, ws: false },
  optimizeDeps: { noDiscovery: true, include: [] } });
const { visualSceneAt, OrbitBackdrop } = await server.ssrLoadModule('/src/game/rendering/OrbitBackdrop.ts');
const { visibleRoadRuns, OrbitRoad } = await server.ssrLoadModule('/src/game/rendering/OrbitRoad.ts');
const { sharedThemes, DEFAULT_ORBIT_THEME } = await server.ssrLoadModule('/src/game-content/shared/themes.ts');
const { resolveBallPair } = await server.ssrLoadModule('/src/game/rendering/PixelBallArt.ts');
const { GemBallEffects } = await server.ssrLoadModule('/src/game/rendering/OrbitBalls.ts');
const { ballTemplate } = await server.ssrLoadModule('/src/game-content/shared/ballTemplate.ts');
await server.close();

test('只预载本关主题及时间线的不同背景，选段仍可直接进入后续场景', () => {
  const loaded = [];
  const scene = { load: { image(key, url) { loaded.push([key, url]); } } };
  const theme = { material: 'pixel', pixelEnvironment: { image: 'dawn' } };
  OrbitBackdrop.preload(scene, theme, { scenes: [{ image: 'dawn' }, { image: 'night' }, { image: 'dawn' }] });
  assert.deepEqual(loaded, [['dawn', 'dawn'], ['night', 'night']]);
});

test('视口保留穿屏路段和贴边接头，分开折返的路线，沿用原图索引', () => {
  const points = [-120, -60, 180, 190, 120, 110, 30, -40].map(x => ({ x, y: 50 }));
  assert.deepEqual(visibleRoadRuns(points, 100, 100, 10), [
    { first: 1, last: 2 }, { first: 4, last: 7 },
  ]);
  assert.deepEqual(visibleRoadRuns(points, 100, 20, 10), []);
});

test('像素道路只提交视口附近的几何，远端增加数百个落点不增加绘图量', () => {
  function render(length) {
    let triangles = 0, circles = 0;
    const graphics = {
      fillStyle() {}, fillRect() {}, lineStyle() {}, lineBetween() {}, clear() {},
      fillTriangle() { triangles++; }, fillCircle() { circles++; },
    };
    const scene = { add: { text() { assert.fail('像素铭牌不能叠加普通文字纹理'); } } };
    const speedTiles = [{ tile: 9, halfTurnBeats: .5 }];
    const road = new OrbitRoad(scene, graphics, { map: { twirlTiles: [], speedTiles }, anchorOffset: 0 });
    road.refreshTheme(sharedThemes.find(theme => theme.id === DEFAULT_ORBIT_THEME));
    const points = Array.from({ length }, (_, index) => ({ x: 60 * (index - 6), y: 125 }));
    road.draw({ width: 400, height: 250, grid: 2, spacing: 60, points, current: 8, last: length - 1,
      hit: { index: 0 }, pose: { anchor: 8 }, symbols: { cell: 2 } }, undefined, () => {});
    return { triangles, circles };
  }
  const short = render(30);
  assert.ok(short.triangles > 0 && short.circles > 0);
  assert.deepEqual(render(600), short);
});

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
  const effects = new GemBallEffects(resolveBallPair(ballTemplate));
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
