'use strict';
const assert = require('node:assert/strict');
const {gameRates} = require('./game-fps.js');
const table = require('./dr-game-fps.v1.json');
const cases = require('./game-fps-cases.json');
const sources = Object.entries(table.chapters).map(([ch, entry]) =>
  ({file: 'chapter' + ch + '_windows/data.win', sha256: entry.sha256}));
const pkg = {id: 'a'.repeat(64), game: 'DR', sources};
const zh = {...pkg, sources: sources.map(({file}, i) =>
  ({file, sha256: table.chapters[i + 1].zhSha256}))};
const desktop = v => ({...v, id: pkg.id + ':' + v.id, package_id: pkg.id});

assert.equal(cases.length, 17);
for (const v of cases) {
  for (const item of [v, desktop(v)]) {
    assert.deepEqual(gameRates(table, pkg, item, v.only), v.expected, v.label);
    assert.deepEqual(gameRates(table, zh, item, v.only), v.expected, v.label);
  }
}

assert.deepEqual(Object.keys(table.chapters), ['1', '2', '3', '4', '5']);
for (const {file, sha256} of [...sources, ...zh.sources]) {
  assert.match(sha256, /^[0-9a-f]{64}$/, file);
}
assert.equal(new Set([...sources, ...zh.sources].map(s => s.sha256)).size, 10);
function checkCoverage(pack, counts, variants, multiple, pairs) {
  const merged = new Map();
  for (const [ch, entry] of Object.entries(table.chapters)) {
    let count = 0;
    for (const [id, {fps, originalOnly}] of Object.entries(entry.byVariant)) {
      assert(fps.length);
      const rates = gameRates(table, pack, desktop({id, chapters: [+ch]}));
      assert.deepEqual(rates, pack === zh && originalOnly ? [] : fps);
      if (!rates.length) continue;
      count++;
      if (!merged.has(id)) merged.set(id, new Set());
      for (const f of rates) merged.get(id).add(f);
    }
    assert.equal(count, counts[ch - 1]);
  }
  assert.equal(merged.size, variants);
  assert.equal([...merged.values()].filter(r => r.size > 1).length, multiple);
  assert.equal([...merged.values()].reduce((n, rates) => n + rates.size, 0), pairs);
}
checkCoverage(pkg, [255, 526, 470, 794, 855], 2458, 432, 3153);
checkCoverage(zh, [255, 524, 448, 790, 854], 2429, 431, 3123);

const candy = cases[0], shared = cases[13];
const ch2 = sources[1], ch4 = sources[3], wrong = {...ch2, sha256: '0'.repeat(64)};
for (const patch of [{game: 'UT'}, {game: 'GM'}, {sources: undefined}, {sources: []},
    {sources: [wrong]}, {sources: [ch2, wrong]}, {sources: [wrong, ch2]},
    {sources: [ch2, ch2]}, {sources: [ch4]}]) {
  assert.deepEqual(gameRates(table, {...pkg, ...patch}, candy), []);
}
for (const item of [{...candy, chapters: [4]}, {...candy, id: candy.id.slice(0, 8)},
    {...candy, id: '0'.repeat(64)}, {...desktop(candy), package_id: 'b'.repeat(64)}]) {
  assert.deepEqual(gameRates(table, pkg, item), []);
}
assert.deepEqual(gameRates(table, {...pkg, id: 'b'.repeat(64)}, desktop(candy)), []);
assert.deepEqual(gameRates(table, {...pkg, sources: [ch4, wrong]}, shared), [10.02, 30]);
assert.deepEqual(gameRates(table, {...pkg, sources: [ch2]}, shared), [7.5, 10, 10.02]);
assert.deepEqual(gameRates(table, {...pkg, sources: [...sources].reverse()}, shared), shared.expected);
const old5 = {...sources[4], sha256: 'b6dee44ee31d6590d2f1b773a7cd730273493401c4cb27d500ef6585fdaff402'};
for (const list of [[...sources.slice(0, 4), old5], [...sources, zh.sources[4]]]) {
  const mixed = {...pkg, sources: list};
  assert.deepEqual(gameRates(table, mixed, shared, 5), []);
  assert.deepEqual(gameRates(table, mixed, shared), [7.5, 10, 10.02, 30]);
}
const sign = {name: 'spr_lw_conbini_open_sign', chapters: [5],
  id: '64d7c7522d84ef4eb779446086456a9b29360e51e7f82784154b6b6aed77949e'};
const translatedSign = {...sign, id: 'a495e2e8008b2d601e9b1328b4c24706a7617c8395a23c0a7cf1ad23f27e6b8d'};
assert.deepEqual(gameRates(table, pkg, sign), [1.5]);
assert.deepEqual(gameRates(table, zh, sign), []);
assert.deepEqual(gameRates(table, zh, translatedSign), []);
assert.deepEqual(gameRates(null, pkg, candy), []);
console.log('PASS: 17 cases, raw and desktop IDs, source isolation, 2458 original / 2429 translated variants');
