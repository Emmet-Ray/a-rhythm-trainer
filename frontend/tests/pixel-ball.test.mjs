import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createServer } from 'vite';
const server = await createServer({ configFile: false, server: { middlewareMode: true, watch: null, ws: false }, optimizeDeps: { noDiscovery: true, include: [] } });
const { ballTemplate, contrastBalls } = await server.ssrLoadModule('/src/game-content/shared/ballTemplate.ts');
const { paintPixelBall, createPixelBallTextures, resolveBallPair } = await server.ssrLoadModule('/src/game/rendering/PixelBallArt.ts');
const { GemBallEffects, gemTrailOffsets } = await server.ssrLoadModule('/src/game/rendering/OrbitBalls.ts');
const classic = resolveBallPair(ballTemplate);
await server.close();
function surface() {
  return { pixels: new Map(), clearRect() { this.pixels.clear(); }, fillRect(x,y,w,h) { assert.equal(w,1); assert.equal(h,1); this.pixels.set(`${x},${y}`,this.fillStyle); } };
}
test('统一模板保留14格造型、透明留白及双球身份；轮廓覆盖不改变内部切面', () => {
  assert.equal(ballTemplate.rows.length,14);
  for (const row of ballTemplate.rows) assert.match(row,/^[.OSBLHC]{14}$/);
  const jade=surface(), amber=surface(), outlined=surface();
  paintPixelBall(jade, classic.primary);
  paintPixelBall(amber, classic.warm);
  paintPixelBall(outlined, resolveBallPair(ballTemplate, { outline: 0x111d2a }).primary);
  assert.deepEqual([...jade.pixels.keys()],[...amber.pixels.keys()]);
  assert.deepEqual([...jade.pixels.keys()],[...outlined.pixels.keys()]);
  for (const [point,color] of jade.pixels) {
    const [x,y]=point.split(',').map(Number); assert.ok(x>=14&&x<28&&y>=14&&y<28);
    const role=ballTemplate.rows[y-14][x-14];
    assert.equal(outlined.pixels.get(point),role==='O'?'#111d2a':color);
    if (!['O','C'].includes(role)) assert.notEqual(amber.pixels.get(point),color);
  }
  assert.ok([...jade.pixels.values()].includes('#dcebc8'));
  assert.ok([...amber.pixels.values()].includes('#f1dfae'));
});
test('主题往返复用纹理，双球身份和轮廓分离，缓存不跨场景', () => {
  let created=0;
  const scene={textures:{createCanvas(key,width,height){created++;return {key,width,height,context:surface(),setSmoothPixelArt(){},refresh(){}};}}};
  const texture = createPixelBallTextures(scene);
  const get = (warm, appearance) => texture(resolveBallPair(ballTemplate, appearance)[warm ? 'warm' : 'primary']);
  const first=get(false); assert.equal(first.width,42);assert.equal(first.height,42);
  assert.equal(get(false,{}),first);assert.equal(get(false,{outline:ballTemplate.outline}),first);
  assert.notEqual(get(true),first);const rain=get(false,{outline:0x111d2a});assert.notEqual(rain,first);
  assert.equal(get(false),first);assert.equal(get(false,{outline:0x111d2a}),rain);assert.equal(created,3);
  const changed = get(false, { primary: { palette: contrastBalls.primary.palette } });
  assert.notEqual(changed, first);
  assert.equal(get(false, { primary: { ...contrastBalls.primary, guide: 0 } }), changed);
  const patterned = get(false, { primary: { pattern: contrastBalls.warm.pattern } });
  assert.notEqual(patterned, first);
  assert.deepEqual([...patterned.context.pixels.keys()], [...first.context.pixels.keys()]);
  assert.notDeepEqual(patterned.context.pixels, first.context.pixels);
  assert.equal(get(true, { primary: contrastBalls.primary }), get(true));
  const otherScene={textures:{createCanvas:scene.textures.createCanvas}};
  assert.notEqual(createPixelBallTextures(otherScene)(classic.primary),first);
});

// Fixed hashes of decoded, accepted PNG pixels; independent of the editable template.
test('生成像素与已验收宝石逐像素一致', () => {
  const cases = [[false, 1121578, "280225487a744713468c598f879b9f96c09543ad8d94bd4ecd03a5734ef6d8c1"], [true, 1121578, "7a26e0d7e140f432b12e33ff0997d8e392575d553b505c4dbb1c8f8bf62bccf4"], [false, 1319722, "82ad1f12cf69796772c9fc1b1976e51abc118ce2aea4e9c4f6bc696a4d74ed55"], [true, 1319722, "d65318733e27d20a3cbd68bbb74823bf366f2aaea46054aeaa22888df31b68e4"]];
  for (const [warm,outline,hash] of cases) {
    const ctx=surface(), rgba=Buffer.alloc(14*14*4);
    paintPixelBall(ctx,resolveBallPair(ballTemplate, { outline })[warm ? 'warm' : 'primary']);
    for (let y=0;y<14;y++) for (let x=0;x<14;x++) {
      const color=ctx.pixels.get(`${x+14},${y+14}`); if (!color) continue;
      const rgb=parseInt(color.slice(1),16), offset=(y*14+x)*4;
      rgba.set([rgb>>16&255,rgb>>8&255,rgb&255,255],offset);
    }
    assert.equal(createHash('sha256').update(rgba).digest('hex'),hash);
  }
});

test('关卡图案不可穿透公共轮廓，错误定位到球、行或色阶', () => {
  const pattern = contrastBalls.warm.pattern;
  for (const bad of ['HHH', 'HHHHH', 'H.HH', 'HOHH', 'ZHHL']) {
    assert.throws(() => resolveBallPair(ballTemplate, { warm: { pattern: [bad, ...pattern.slice(1)] } }), /warm.pattern row 1/);
  }
  assert.throws(() => resolveBallPair(ballTemplate, { primary: { pattern: [...pattern, 'S'] } }), /primary.pattern needs 12/);
  assert.throws(() => resolveBallPair(ballTemplate, { primary: { palette: ballTemplate.warm } }), /distinct/);
  for (const color of [-1, 0x1000000, 1.5, NaN]) {
    assert.throws(() => resolveBallPair(ballTemplate, { primary: { guide: color } }), /primary.guide/);
    assert.throws(() => resolveBallPair(ballTemplate, { warm: { palette: { ...ballTemplate.warm, B: color } } }), /warm.palette.B/);
  }
});

test('引导弧跟随当前运动球，减少动态效果保留弧线及落点，关闭拖尾和命中装饰', () => {
  const pair = resolveBallPair(ballTemplate, contrastBalls);
  const effects = new GemBallEffects(pair);
  const frame = {
    anchor: { x: 0, y: 0 }, grid: 2, diameter: 28, spacing: 60, angle: 0, targetAngle: Math.PI, direction: 1,
    moving: true, elapsedMs: 130, radiansPerMs: .01, hit: { warm: false, age: 70, point: { x: 60, y: 0 } },
  };
  function draw(changes, decoration) {
    const pixels = [];
    const g = {
      fillStyle(color, alpha) { this.color = color; this.alpha = alpha; },
      fillRect(...rect) { pixels.push([this.color, this.alpha, ...rect]); },
    };
    effects.draw(g, { ...frame, motion: false, movingWarm: false, ...changes }, decoration);
    return pixels;
  }
  for (const movingWarm of [false, true]) {
    const sprite = movingWarm ? pair.warm : pair.primary;
    const guide = draw({ movingWarm, moving: false, hit: null });
    assert.ok(guide.some(([color]) => color === sprite.guide));
    assert.ok(guide.some(([color]) => color === sprite.outline));
    assert.equal(effects.landingHighlight(119, movingWarm), sprite.palette.H);
    assert.equal(effects.landingHighlight(120, movingWarm), undefined);
    const normal = draw({ movingWarm, motion: true });
    for (const accent of ['ripple', 'stardust', 'signal', 'pulse']) {
      assert.deepEqual(draw({ movingWarm }, accent), guide);
      assert.ok(draw({ movingWarm, motion: true }, accent).length > normal.length);
      assert.deepEqual(draw({ movingWarm, motion: true, moving: false, hit: { ...frame.hit, age: 240 } }, accent), guide);
    }
  }
});

test('专属拖尾从球缘开始，只绘制本段最近 160 毫秒实际经过的圆弧', () => {
  const trail = elapsed => gemTrailOffsets(3, 90, .002, elapsed, 21);
  assert.deepEqual(trail(0), []);
  assert.deepEqual(trail(120), []);
  assert.deepEqual(trail(130), [22.5 / 90]);
  assert.deepEqual(trail(160), [22.5 / 90, 28.5 / 90]);
  assert.deepEqual(trail(800), trail(160));
  assert.deepEqual(gemTrailOffsets(3, 90, .002, 160), [6, 12, 18, 24].map(n => n / 90));
});
