const { test } = require('node:test');
const assert = require('node:assert/strict');
const T = require('../app/trends.js');
const M = require('../app/model.js');
test('Taipei week rolls at Monday midnight, with stable choices within the week', () => {
  const monday = T.weekly('dog', new Date('2026-12-13T16:00:00Z'));
  const sunday = T.weekly('dog', new Date('2026-12-20T15:59:59Z'));
  const next = T.weekly('dog', new Date('2026-12-20T16:00:00Z'));
  assert.equal(monday.key, '2026-12-14');
  assert.equal(monday.end, '2026-12-20');
  assert.deepEqual(monday, sunday);
  assert.notDeepEqual(next.items.map(t => t.id), monday.items.map(t => t.id));
});
test('52 weeks each select three species-appropriate ideas and the fixed sleep task', () => {
  for (const species of ['dog', 'cat']) {
    const seen = new Set(); let last = null;
    for (let n = 0; n < 52; n++) {
      const w = T.weekly(species, new Date(Date.UTC(2026, 0, 5 + n * 7)));
      assert.equal(w.items.length, 4);
      assert.equal(new Set(w.items.map(t => t.id)).size, 4);
      assert.equal(w.items.filter(t => t.id === 'sleep').length, 1);
      w.items.forEach(t => { assert.ok(t.species.includes(species)); seen.add(t.id); });
      const ids = w.items.map(t => t.id).join(','); assert.notEqual(ids, last); last = ids;
    }
    assert.deepEqual([...seen].sort(), T.trends.filter(t => t.species.includes(species)).map(t => t.id).sort());
  }
});
test('every referenced source is present, unique and embeddable using allowed platforms', () => {
  assert.equal(new Set(T.sources.map(s => s.id)).size, T.sources.length);
  for (const t of T.trends) for (const id of t.sourceIds) assert.ok(T.sources.some(s => s.id === id));
  for (const s of T.sources) assert.match(T.embed(s), /^https:\/\/(www\.instagram\.com|www\.youtube-nocookie\.com|www\.facebook\.com)\//);
  assert.equal(T.embed({ url: 'https://example.com/watch?v=bPR2vrnCeiY' }), null);
});
test('30 is the prompt boundary, and baseline changes still use the original trend logic', () => {
  assert.equal(M.BREATH_LIMIT, 30);
  assert.equal(M.absoluteThreshold([30, 30, 30], 30).state, 'normal');
  assert.equal(M.absoluteThreshold([31, 31, 31], 30).state, 'alert');
  const base = Array(8).fill(10);
  assert.equal(M.baselineDrift([...base, 20]).state, 'watch');
  assert.equal(M.baselineDrift([...base, 20, 20, 20]).state, 'alert');
});
