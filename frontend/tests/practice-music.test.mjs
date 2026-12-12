import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createServer } from 'vite';
const server = await createServer({ configFile: false, server: { middlewareMode: true, watch: null, ws: false }, optimizeDeps: { noDiscovery: true, include: [] } });
const { gameLevels } = await server.ssrLoadModule('/src/game/catalog.ts');
const { createLevelTrack } = await server.ssrLoadModule('/src/game/core/GameLevel.ts');
const { compileMultipartScore } = await server.ssrLoadModule('/src/game/core/MultipartScore.ts');
const { selectOrbitRange } = await server.ssrLoadModule('/src/game/core/OrbitTrack.ts');
const { visualSceneAt } = await server.ssrLoadModule('/src/game/rendering/OrbitBackdrop.ts');
await server.close();

const studies = gameLevels.filter(level => level.category === 'rhythm');
test('十三首原创练习曲各有独立旋律、场景与可定位乐段', () => {
  assert.equal(studies.length, 13);
  assert.equal(new Set(studies.map(l => l.music.title)).size, studies.length);
  assert.equal(new Set(studies.map(l => l.visualTheme.pixelEnvironment.image)).size, studies.length);
  for (const level of studies) {
    const track = createLevelTrack(level), score = level.music;
    assert.equal(level.creatorModel, 'GPT-6.3 Astra');
    assert.match(score.credit, /原创/);
    assert.equal(score.bars.length, level.exercise.measures.length);
    const seconds = 60 * track.durationBeats / score.recommendedBpm;
    assert.ok(seconds >= 30 && seconds <= 60, level.id);
    assert.ok(score.sections.length >= 3);
    for (const section of score.sections) {
      const start = section.measure;
      const part = selectOrbitRange(track, {startMeasure:start, endMeasure:start+1});
      assert.equal(part.targets[0], 0);
      assert.ok(new Set(score.parts[0].notes.filter(n => n.beat >= start*4 && n.beat < start*4+4).map(n => n.midi)).size > 1);
    }
    assert.ok(level.visualTheme.ballAppearance.primary.pattern);
    assert.ok(level.visualTheme.ballAppearance.warm.pattern);
  }
});

test('全曲只击主旋律，练习谱、发声和实际落点逐音对齐，伴奏没有代弹', () => {
  for (const level of studies) {
    const track = createLevelTrack(level);
    const {notes, hits} = compileMultipartScore(level.music);
    const lead = notes.filter(n => n.part.id === 'melody');
    const backing = notes.filter(n => n.part.id !== 'melody');
    assert.equal(lead.length, track.targets.length, level.id);
    assert.equal(hits.length, lead.length);
    assert.ok(backing.length && backing.every(n => n.hit === null));
    hits.forEach(({beat, notes: group}, i) => {
      assert.deepEqual(group, [lead[i]], level.id);
      assert.ok(Math.abs(track.targets[i] - beat) < 1e-8);
      assert.ok(Math.abs(beat + lead[i].duration - (track.targets[i+1] ?? track.durationBeats)) < 1e-8);
      assert.ok(!backing.some(n => n.part.preset.kind !== 'drums' && n.midi === lead[i].midi &&
        Math.abs(n.beat-beat) < 1e-8), level.id+' unison at '+beat);
    });
  }
});

test('从黎明到繁星重现第一关乐句，选段直达对应场景，减少动态效果时跳过淡化', () => {
  const last = studies.at(-1), track = createLevelTrack(last);
  const opening = level => level.music.parts[0].notes.slice(0,4).map(n => n.midi);
  assert.deepEqual(opening(last),opening(studies[0]));
  for (const [i, image] of last.images.entries()) {
    const part = selectOrbitRange(track,{ startMeasure:i*4, endMeasure:(i+1)*4 });
    const frame = visualSceneAt(last.visualTimeline,part,0,false);
    assert.equal(frame.current.image,image.url);
    assert.equal(frame.mix,1);
    assert.equal(visualSceneAt(last.visualTimeline,part,4,true).mix,1);
  }
});
