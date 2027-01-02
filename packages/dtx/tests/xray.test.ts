import assert from 'node:assert/strict';
import { test } from 'node:test';
import { HOURS, RULESET, tickAt } from '@nepenthe/market-core';
import { makeDay } from '../../market-core/src/day.ts';
import { hidden } from '../../market-core/src/hidden.ts';
import { COMPANIES } from '../../market-core/src/rulebook.ts';
import { worldOf } from '../../market-core/src/world/world.ts';
import type { Traced, Xray, Question } from '../src/contract/xray.ts';
import { replay, SimDesk, START, type Asked } from '../src/market/desk.ts';
import { cast, dayFor, nameOf, type Scene, type Take } from '../src/market/scene.ts';
import { SCENES } from '../src/market/scenes.ts';
import { checkFile } from '../scripts/check-rules.ts';
import { deskOf, order, windowOn } from './help.ts';

const small = (take: Take) => makeDay({ ruleset: RULESET, ...dayFor(take) }, { companies: take.names, checkpoints: false }), open = (scene: Scene, n = 0) => new SimDesk({ scene: scene.id, take: n }, START, small(scene.takes[n]!));
const xrayOf = (desk: SimDesk) => desk.answer({ kind: 'xray' }) as Xray, sum = (all: readonly number[]) => all.reduce((a, b) => a + b, 0), near = (a: number, b: number, by = 1) => assert.ok(Math.abs(a - b) <= by, `${a} is not ${b}`);
const RUMOURS = SCENES.find((s) => s.id === 'true-or-false')!;

/** A day of free play with some trades in it, ended by the visitor. */
function traded(seed = 'xray'): SimDesk {
  const desk = deskOf(seed), send = (more: Parameters<typeof order>[0], then: number) => { assert.ok((desk.answer({ kind: 'place', order: order(more) }) as { ok: boolean }).ok); desk.run(then); };
  desk.run(HOURS.opens + 300);
  send({ qty: 3000 }, 200); send({ instrument: 'ITC', side: 'sell', qty: 1500 }, 400);
  send({ side: 'sell', type: 'limit', price: desk.feed.quote('RELIANCE').ask, qty: 1000 }, 900); send({ side: 'sell', qty: 1500 }, 60);
  desk.session.end('left');
  return desk;
}

test('nothing of the truth reaches the page before the session has ended', async () => {
  const take = RUMOURS.takes[0]!, desk = open(RUMOURS), page = await windowOn(desk), play = page.play!, name = take.names[0]!;
  const asks = [() => play.questions(), () => play.xray(), () => play.traced(name)], refused = async () => { for (const ask of asks) await assert.rejects(ask, /opens when the session has ended/); };
  await refused();
  desk.run(tickAt('15:30'));
  await refused();
  play.begin(); page.controls!.speed(5);
  assert.ok((await page.broker.place(order({ instrument: name, qty: 500 }))).ok);
  page.feed.subscribe({ ids: take.names, quote: true, depth: 5, trades: true, bars: '1m' }, () => {});
  while (desk.session.state === 'on') { desk.pass(200); if (desk.market.view.tick % 300 < 5) await refused(); }
  // Every part of every message until then is one that the desk is meant to have, and none is about what is hidden.
  const before = page.sent.filter((m) => !(m.kind === 'frame' && m.standing?.ended)), words = JSON.stringify(before.filter((m) => m.kind !== 'fault' && m.kind !== 'ask')), parts = new Set([...words.matchAll(/"(\w+)":/g)].map((m) => m[1]!));
  for (const hidden of ['reveal', 'measured', 'met', 'moves', 'alone', 'drift', 'against', 'early', 'right', 'because', 'true', 'weather', 'regime', 'pulls', 'rare', 'large', 'walls', 'stops']) assert.ok(!parts.has(hidden), hidden);
  assert.ok(take.reveal.every((t) => !words.includes(cast(t, take))) && before.length > 100);
  const waits = play.xray(), questions = await play.questions();
  while (play.standing().measured !== 1) desk.pass(16);
  const told = await waits;
  assert.equal(questions.length, 3);
  assert.ok(questions.every((q) => !('right' in q) && !('because' in q)));
  assert.deepEqual(told.answers.map((a) => a.id), questions.map((q) => q.id));
  assert.ok((await play.traced(name)).worth.length > 100);
});

test('no file but the desk’s own keeper may read the truth', () => {
  const from = (spec: string) => `import { x } from '${spec}';`;
  for (const [file, spec] of [['panes/quote.tsx', '@nepenthe/market-core/xray'], ['market/feed.ts', '@nepenthe/market-core/xray'], ['market/director.ts', './xray.ts'], ['market/broker.ts', './guesses.ts'], ['shell/state.ts', '../market/xray.ts'], ['market/feed.ts', '../../../market-core/src/hidden.ts']] as const) assert.equal(checkFile(file, from(spec)).length, 1, `${file} ${spec}`);
  assert.deepEqual([checkFile('market/xray.ts', from('@nepenthe/market-core/xray')), checkFile('market/desk.ts', from('./xray.ts')), checkFile('panes/xray.tsx', from('../contract/xray.ts'))], [[], [], []]);
});

test('what an order did to the price is the live price less the price without it, and nothing without one', () => {
  const idle = deskOf('idle'); idle.run(HOURS.opens + 900); idle.session.end('left');
  assert.deepEqual([xrayOf(idle).cost, xrayOf(idle).met, xrayOf(idle).against], [{ spread: 0, pushed: 0, drift: 0 }, [], []]);

  const desk = deskOf('push'), at = HOURS.opens + 600;
  desk.run(at);
  const before = desk.feed.quote('RELIANCE'), middle = (before.bid + before.ask) / 2;
  desk.answer({ kind: 'place', order: order({ qty: 3000 }) });
  desk.run(300);
  desk.answer({ kind: 'place', order: order({ side: 'sell', qty: 3000 }) });
  desk.run(30); desk.session.end('left');
  const { met, cost } = xrayOf(desk), { fills } = desk.broker.account(), q = untouchedAt(at + 300).view.quote('RELIANCE'), untouched = (q.bid + q.ask) / 2;
  // The first order met the same market that would have been there, so all it paid past half the gap was its own doing.
  const first = fills.filter((f) => f.order === 1), paid = sum(first.map((f) => (f.px - middle) * f.qty)), half = (before.ask - before.bid) / 2 * 3000;
  assert.ok(met.slice(0, first.length).every((m) => m.alone === middle && m.came));
  // The second met a price that the first had moved, and is judged by the one that was never touched.
  const second = fills.filter((f) => f.order === 2);
  assert.ok(met.slice(first.length).every((m) => m.alone === untouched));
  const back = sum(second.map((f) => (untouched - f.px) * f.qty)), halves = half + (q.ask - q.bid) / 2 * 3000;
  near(cost.spread, halves); near(cost.pushed, paid + back - halves); assert.equal(cost.drift, 0);
  assert.ok(cost.pushed > 0);
});
/** The same day as `push`, untouched. */
function untouchedAt(tick: number) { const { market } = deskOf('push'); market.step(tick); return market; }

test('the parts of a result add up to it', () => {
  const desk = traded('xray2'), { met, against, worth, cost, names, lines } = xrayOf(desk), { fills, funds } = desk.broker.account(), gross = funds.realised + funds.open;
  assert.equal(met.length, fills.length);
  assert.equal(sum(against.map((a) => a.result)), gross);
  assert.equal(worth.moved + worth.price, gross);
  assert.deepEqual([sum(against.map((a) => a.qty)), sum(against.map((a) => a.fills))], [sum(fills.map((f) => f.qty)), fills.length]);
  assert.deepEqual([...names].sort(), ['ITC', 'RELIANCE']);
  // Whoever waits with a limit earns part of the gap, and whoever arrives pays it.
  const waited = met.filter((_, i) => fills[i]!.order === 3), arrived = met.filter((_, i) => fills[i]!.order === 1);
  assert.ok(waited.length > 0 && waited.every((m) => !m.came) && arrived.length > 0 && arrived.every((m) => m.came) && cost.pushed > 0);
  assert.ok(worth.bought! < 0.01 && worth.bought! > -0.01 && worth.sold! < 0.01 && worth.sold! > -0.01);
  assert.ok(lines.every((l, i) => !i || l.time >= lines[i - 1]!.time));
});

test('what moved a share’s worth adds up to all of it', () => {
  const desk = traded(), close = desk.market.view.instruments.find((i) => i.id === 'RELIANCE')!.previousClose, { pulls, worth, ended } = desk.answer({ kind: 'traced', id: 'RELIANCE' }) as Traced, { weather } = xrayOf(desk);
  near(sum(pulls.map((p) => p.night + p.day)), ended.worth / close - 1, 2e-4);
  near(sum(pulls.map((p) => p.night)), worth[0]! / close - 1, 1e-3);
  assert.ok(pulls.some((p) => p.cue === 'us' && p.night) && pulls.some((p) => p.of === 'market'));
  assert.ok(pulls.every((p, i) => !i || Math.abs(p.night + p.day) <= Math.abs(pulls[i - 1]!.night + pulls[i - 1]!.day)));
  assert.ok(weather.rough > 0.3 && weather.held >= 0);
});

test('a name’s worth is what the market held it to be, and its holders come to nothing', () => {
  const desk = traded(), { price, worth, every, from, net } = desk.answer({ kind: 'traced', id: 'RELIANCE' }) as Traced, { view } = desk.market, again = deskOf('xray').market;
  assert.equal(sum(Object.values(net)), 0);
  assert.equal(net.you, sum(desk.broker.account().fills.filter((f) => f.instrument === 'RELIANCE').map((f) => (f.side === 'buy' ? f.qty : -f.qty))));
  assert.equal(price.length, worth.length);
  assert.equal(from + (price.length - 1) * every, desk.feed.clock(1).time - (view.tick % every));
  for (const tick of [HOURS.opens + 5, HOURS.opens + 300, HOURS.opens + 1000]) { again.step(tick - again.view.tick); near(worth[tick / every]!, hidden(again).fair('RELIANCE'), 0.051); }
  assert.throws(() => desk.answer({ kind: 'traced', id: 'NIFTY' }), RangeError);
});

test('it shows the large orders, the walls nobody meant, and the stops the price reached', () => {
  const desk = deskOf('walls 4', undefined, ['TCS', 'INFY']); desk.run(4000); desk.session.end('left');
  const { large, walls, stops } = desk.answer({ kind: 'traced', id: 'TCS' }) as Traced, opens = desk.feed.clock(1).time - desk.market.view.tick;
  assert.ok(large.length > 0 && large.every((l, i) => l.done >= 0 && l.before + l.done <= l.total && l.day >= 1 && l.day <= l.days && /^(Foreign|Domestic|Index|Quant) fund \d$|^Insurer \d$/.test(l.who) && (!i || l.total <= large[i - 1]!.total)), JSON.stringify(large));
  // It stood for under a minute, and then it was taken back.
  assert.deepEqual(walls.map((w) => w.time - opens), [1826]);
  assert.ok(walls[0]!.until > walls[0]!.time && walls[0]!.until - walls[0]!.time < 60);
  assert.ok(walls[0]!.qty > 1000 && walls[0]!.px % 5 === 0);
  assert.ok(stops.set >= stops.hit && stops.set > 0);
  assert.deepEqual((desk.answer({ kind: 'traced', id: 'INFY' }) as Traced).walls, []);
});

test('a session on which something rare happened says what it was, and any other says nothing', () => {
  const world = worldOf('wilds'), from = world.placeOf('2026-12-24'), says = new Set<string>();
  for (const kind of ['mistake', 'outside', 'block', 'hoax', 'hole', 'policy'] as const) {
    let place = from;
    while (world.session(place).wild?.kind !== kind) place++;
    const { date, wild } = world.session(place), name = COMPANIES[Math.max(0, wild!.company)]!.id, desk = new SimDesk({ seed: 'wilds', date, wire: 'normal' }, undefined, makeDay({ ruleset: RULESET, seed: 'wilds', date, wire: 'normal' }, { companies: [name], whole: true, checkpoints: false }));
    desk.run(wild!.tick + 30); desk.session.end('left');
    const { rare } = xrayOf(desk).weather;
    assert.equal(rare?.instrument, wild!.company < 0 ? undefined : name);
    assert.ok(rare!.says.includes(`{${name}}`) === (wild!.company >= 0) && !/[{]-?\d|undefined/.test(rare!.says) && rare!.time % 60 >= 0, rare!.says);
    says.add(rare!.says);
  }
  assert.equal(says.size, 6);
  assert.equal(xrayOf(traded()).weather.rare, undefined);
});

test('a day on which nothing was traded is told of the first share in view, and stays with it', async () => {
  const desk = deskOf('nothing traded'), { controls, play } = await windowOn(desk);
  desk.run(HOURS.opens + 900);
  controls!.care({ names: ['NIFTY', 'ITC', 'TITAN'], levels: [] });
  desk.session.end('left');
  const questions = await play!.questions();
  controls!.care({ names: ['TITAN'], levels: [] });
  const { names, answers } = xrayOf(desk);
  assert.deepEqual(names, ['ITC']);
  assert.equal(questions.length, 3);
  assert.deepEqual(answers.map((a) => a.id), questions.map((q) => q.id));
  assert.ok(questions.some((q) => q.asks.includes('{ITC}')) && !questions.some((q) => q.asks.includes('{TITAN}')));
});

test('every scene has three questions, and their answers are what its file says', () => {
  for (const s of SCENES) for (const [n, t] of s.takes.entries()) {
    const desk = open(s, n), [first] = t.names;
    desk.run(tickAt('15:30')); desk.session.begin(); desk.answer({ kind: 'place', order: order({ instrument: first!, qty: 20 }) }); desk.run(tickAt('15:30'));
    assert.equal(desk.session.state, 'over');
    const questions = desk.answer({ kind: 'questions' }) as Question[], { answers, lines } = xrayOf(desk), where = `${s.title}, day ${n + 1}`;
    assert.equal(questions.length, 3, where);
    questions.forEach((q, i) => { assert.ok(answers[i]!.right >= 0 && answers[i]!.right < q.options.length && new Set(q.options).size === q.options.length, `${where}: ${q.asks}`); });
    // Each line of the file comes with its own truth, beside what the wire printed of itself. What was never printed is told of without a number.
    const printed = t.lines.filter((l) => l.text), told = lines.filter((l) => l.id !== undefined), key = (at: string, on: string) => `${at.slice(0, 5)} ${on}`;
    const found = new Map(told.map((l) => [key(new Date(l.time * 1000).toISOString().slice(11, 16), l.instrument ?? '*'), l]));
    for (const l of printed) { const seen = found.get(key(l.at, nameOf(l.on, t))); assert.deepEqual([seen?.true, !!seen?.early], [l.true, !!l.early], `${where}: ${l.at} ${l.text}`); }
    assert.equal(sum(lines.map((l) => l.many ?? (l.id === undefined ? 1 : 0))), t.lines.length - printed.length, where);
    const early = answers.find((a) => a.id === 'early'), about = questions.find((q) => q.id === 'early'), line = printed.find((l) => about?.asks.includes(l.at.slice(0, 5)) && about.asks.includes(`{${nameOf(l.on, t)}}`));
    assert.equal(early?.right, line && (line.early ? 0 : 1), `${where}: ${about?.asks}`);
  }
});

test('a session tells the same X-ray however it was run', () => {
  const take = RUMOURS.takes[1]!, name = take.names[0]!, asked: Asked[] = [{ tick: tickAt('10:02:20'), question: { kind: 'place', order: order({ instrument: name, qty: 900 }) } }, { tick: tickAt('10:12:00'), question: { kind: 'place', order: order({ instrument: name, side: 'sell', qty: 900 }) } }];
  const once = replay({ scene: RUMOURS.id, take: 1 }, asked, undefined, small(take)), live = open(RUMOURS, 1);
  live.run(tickAt('15:30'));
  live.session.begin();
  for (const a of asked) { while (live.market.view.tick < a.tick) live.run(Math.min(7, a.tick - live.market.view.tick)); live.answer(a.question); }
  while (live.session.state === 'on') live.run(13);
  while (live.session.standing().state === 'over' && xrayOf(live).met.length === 0) live.pass(16);
  assert.deepEqual(xrayOf(live), xrayOf(once));
  assert.deepEqual(live.answer({ kind: 'traced', id: name }), once.answer({ kind: 'traced', id: name }));
});
