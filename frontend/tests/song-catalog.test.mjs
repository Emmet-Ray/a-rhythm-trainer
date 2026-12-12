import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createServer } from 'vite';
import { validateSongCredits } from '../scripts/lib/song-credits.mjs';

const server = await createServer({ configFile: false, server: { middlewareMode: true, watch: null, ws: false },
  optimizeDeps: { noDiscovery: true, include: [] } });
const { createSongCatalog, songByline } = await server.ssrLoadModule('/src/game/ui/songCatalog.ts');
const { songRoles } = await server.ssrLoadModule('/src/game/core/SongCredits.ts');
await server.close();

const singer = { id: 'wind', name: '风', aliases: ['風', 'Wind'] };
const lyricist = { id: 'rain', name: '雨' };
const solo = { id: 'sun', artists: [singer], composers: [singer], lyricists: [lyricist] };
const levels = [
  { id: 'first', title: '日', creatorModel: 'A', song: solo },
  { id: 'second', title: '日', creatorModel: 'B', song: solo },
  { id: 'third', title: '雨', creatorModel: 'A', song: { id: 'sky', composers: [singer] } },
  { id: 'fourth', title: '雪', creatorModel: 'B', song: { id: 'snow', writers: [lyricist] } },
];
const filter = createSongCatalog(levels);
test('艺人优先，器乐显示作曲，缺少历史署名时仍能按曲名查找', () => {
  assert.equal(songByline(levels[0]).text, '风');
  assert.equal(songByline(levels[2]).text, '风');
  assert.equal(songByline(levels[3]).text, '雨');
  const unknown = { title: '月', creatorModel: '未知' };
  assert.equal(songByline(unknown).text, '未署名');
  assert.deepEqual(createSongCatalog([unknown])('月', '', 'all').songs, [unknown]);
});
test('卡片使用简称，完整署名和简称均可搜索，菜单保留全名', () => {
  const composer = { id: 'cloud', name: '云端音乐小组', shortName: '云乐团' };
  const item = { title: '海', song: { id: 'sea', composers: [composer] } };
  assert.deepEqual(songByline(item), { text: '云乐团', full: '云端音乐小组' });
  const search = createSongCatalog([item]);
  for (const term of [composer.shortName, composer.name]) {
    const { songs, authorOptions } = search(term, '', 'all');
    assert.deepEqual(songs, [item]);
    assert.equal(authorOptions[1].name, composer.name);
  }
});
test('姓名、别名、全角和大小写都可搜索，曲名完全匹配排在署名匹配之前', () => {
  for (const term of ['風', '风', ' ＷＩｎＤ ', 'win']) {
    assert.deepEqual(filter(term, '', 'all').songs, levels.slice(0, 3));
  }
  assert.equal(filter('雨', '', 'all').songs[0].id, 'third');
  assert.deepEqual(filter('未知', '', 'all').songs, []);
});
test('跨分工去重，按版本计数，搜索和两个筛选交叉生效，保留零结果的选择', () => {
  const { authorOptions, songs, levelsForModelFilter } = filter('日', 'rain', 'B');
  assert.deepEqual(songs, [levels[1]]);
  assert.deepEqual(levelsForModelFilter, levels.slice(0, 2));
  assert.deepEqual(Object.fromEntries(authorOptions.map(p => [p.id, p.count])), { '': 1, wind: 1, rain: 1 });
  const empty = filter('雪', 'wind', 'B');
  assert.equal(empty.songs.length, 0);
  assert.equal(empty.authorOptions.find(p => p.id === 'wind').count, 0);
  assert.equal(filter('', 'wind', 'all').authorOptions.find(p => p.id === 'wind').count, 3);
});
test('内容校验拒绝缺失署名、冲突的同曲版本、重名 ID 和无效别名', () => {
  const validate = items => validateSongCredits(items, Object.keys(songRoles));
  assert.deepEqual(validate([...levels, { category: 'rhythm' }]), []);
  for (const song of [undefined, { id: 'empty' }, { ...solo, composers: [lyricist] },
    { id: 'bad', composers: [{ id: 'new', name: '林', shortName: ' ' }] },
    { id: 'bad', artists: [singer, singer] }, { id: 'bad', artists: [{ ...singer, name: '林' }] },
    { id: 'bad', composers: [{ id: 'new', name: '林', aliases: [' '] }] }]) {
    assert.match(validate([...levels, { id: 'error-level', song }]).join(), /error-level/);
  }
});
