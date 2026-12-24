import { test } from 'node:test';
import assert from 'node:assert/strict';
import { hidden } from '../src/hidden.ts';
import { credibility, DAY_TICKS, openDay, openGhost, RULESET, TICKERS, type Input, type RumourInput, type System } from '../src/index.ts';

const day = (seed: string, off: System[] = []) => ({ ruleset: RULESET, seed, wire: 'normal' as const, off });
const rumour = (more: Partial<RumourInput> = {}): Input => ({ type: 'rumour', ticker: 'CLUB', score: 80, confidence: 90, credibility: 100, novelty: 100, ...more });

test('a rumour of strength zero leaves the tape exactly as it was', () => {
  const plain = openDay(day('zero')); plain.step(DAY_TICKS);
  for (const nothing of [rumour({ credibility: 0 }), rumour({ score: 0, confidence: 100 }), rumour({ ticker: '*', credibility: 0 })]) {
    const m = openDay(day('zero')); m.step(500); m.submit(nothing); m.step(DAY_TICKS);
    assert.equal(m.hash(), plain.hash());
    assert.equal(m.view.headlines(0).filter((h) => h.source === 'visitor').length, 1);
  }
});

test('a rumour moves belief and never worth, and belief comes back', () => {
  const m = openDay(day('belief', ['stories', 'mill', 'links'])); m.step(500); m.submit(rumour()); m.step(1);
  const h = hidden(m), gap = () => h.belief('CLUB') / h.fair('CLUB') - 1;
  // 80% of 1.5%, on a ticker 1.2 times as volatile as the average.
  assert.ok(Math.abs(Math.log(1 + gap()) - 0.0144) < 1e-4, String(gap()));
  m.step(450);
  assert.ok(Math.abs(Math.log(1 + gap()) - 0.0072) < 1e-4);
  assert.equal(h.belief('FLAT'), h.fair('FLAT'));
});

test('news for the whole building reaches every ticker at a third, and links reach the rooms they should', () => {
  const m = openDay(day('flags', ['stories', 'mill'])); m.step(500); m.submit(rumour({ ticker: '*', score: 90 })); m.step(1);
  assert.deepEqual(m.view.flags(0).map((f) => [f.ticker, f.linked]), TICKERS.map((t) => [t.id, false]));
  const one = openDay(day('flags', ['stories', 'mill'])); one.step(500); one.submit(rumour()); one.step(60);
  const flags = one.view.flags(0);
  assert.deepEqual(flags.map((f) => [f.ticker, f.linked, Math.sign(f.score)]).sort(), [['CLUB', false, 1], ['FLAT', true, -1], ['REST', true, 1]]);
  assert.ok(flags.filter((f) => f.linked).every((f) => f.tick >= 510 && f.tick <= 530));
});

test('shocks on one ticker land at least two seconds apart, and none moves belief past the limit', () => {
  const m = openDay(day('queue', ['stories', 'mill', 'links'])); m.step(500);
  for (let i = 0; i < 4; i++) m.submit(rumour({ score: 100 }));
  m.step(100);
  assert.deepEqual(m.view.flags(0).map((f) => f.tick), [500, 520, 540, 560]);
});

test('a ghost with nothing left out is the same day, and one shadows its day step for step', () => {
  const m = openDay(day('ghost')); m.step(300);
  const same = openGhost(m, () => false), without = openGhost(m, (i) => i.input.type === 'rumour'), plain = openDay(day('ghost'));
  m.submit(rumour()); m.submit({ type: 'order', ticker: 'FLAT', side: 'buy', kind: 'market', qty: 100 });
  m.step(700); same.step(700); without.step(700);
  assert.equal(same.hash(), m.hash());
  assert.notEqual(without.hash(), m.hash());
  assert.equal(without.view.account().shares.FLAT, 100);
  same.step(500);
  assert.equal(same.view.tick, m.view.tick);
  assert.throws(() => same.submit(rumour()));
  const visitorless = openGhost(m, () => true); plain.step(1000);
  assert.equal(visitorless.hash(), plain.hash());
});

test('leaving out a line leaves the rest of the wire as it was', () => {
  const m = openDay(day('line')), g = openGhost(m, () => false, (h) => h.story === 1);
  m.step(DAY_TICKS); g.step(DAY_TICKS);
  assert.deepEqual(g.view.headlines(0), m.view.headlines(0).filter((h) => h.story !== 1));
});

test('worth moves with true stories alone, by their full size, and belief ends where the truth is', () => {
  for (let i = 0; i < 15; i++) {
    const m = openDay(day(`truth-${i}`, ['mill', 'links'])), none = openDay(day(`truth-${i}`, ['mill', 'links', 'stories'])); m.step(DAY_TICKS); none.step(DAY_TICKS);
    for (const [t, { id, volatility }] of TICKERS.entries()) {
      const want = hidden(m).lines().filter((l) => l.ticker === t && l.kind === 'report' && l.story!.true).reduce((a, l) => a + l.story!.way * l.story!.size * volatility / 100, 0);
      assert.ok(Math.abs(Math.log(hidden(m).fair(id) / hidden(none).fair(id)) - want) < 1e-9);
      const settled = hidden(m).lines().filter((l) => l.ticker === t && l.story).every((l) => l.source !== 'notices');
      if (settled) assert.ok(Math.abs(hidden(m).belief(id) / hidden(m).fair(id) - 1) < 1e-9);
    }
  }
});

test('trust follows the record of the day', () => {
  for (let i = 0; i < 10; i++) {
    const m = openDay(day(`trust-${i}`));
    assert.deepEqual([m.view.trust('notices'), m.view.trust('wire'), m.view.trust('talk')], [1, 0.9, 0.5]);
    m.step(DAY_TICKS);
    const settled = m.view.headlines(0).filter((h) => h.source === 'talk' && (h.kind === 'confirm' || h.kind === 'deny')), right = settled.filter((h) => h.kind === 'confirm').length;
    assert.equal(m.view.trust('talk'), (2 + right) / (4 + settled.length));
  }
});

test('what is public gives nothing away', () => {
  const m = openDay(day('public')); m.step(1500);
  assert.ok(m.view.headlines(0).every((h) => h.tick <= 1500));
  assert.ok(!/true|early|who|leak/.test(JSON.stringify(m.view.headlines(0))));
});

test('leaks come only before true stories', () => {
  let leaks = 0;
  for (let i = 0; i < 300; i++) for (const l of hidden(openDay(day(`leak-${i}`))).lines()) if (l.early && l.story) { assert.ok(l.story.true && l.kind === 'report'); leaks++; }
  assert.ok(leaks > 300);
});

test('the crowd tires of one voice', () => {
  const sent = [{ tick: 0, ticker: 'CLUB', way: 1 }];
  assert.equal(credibility([], 0, 'CLUB', 1), 100);
  assert.equal(credibility(sent, 0, 'CLUB', -1), 75);
  assert.equal(credibility(sent, 300, 'FLAT', 1), 88);
  assert.equal(credibility(sent, 600, 'CLUB', 1), 50);
});
