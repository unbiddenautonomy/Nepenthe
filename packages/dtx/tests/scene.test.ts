import assert from 'node:assert/strict';
import { test } from 'node:test';
import { RULESET, tickAt } from '@nepenthe/market-core';
import { makeDay } from '../../market-core/src/day.ts';
import type { SceneNow } from '../src/contract/play.ts';
import { read, asMade, type Saved } from '../src/desk/saved.ts';
import { sceneShelf, SCENE_LIST, wonAfter, type Shelf } from '../src/desk/scene-desk.ts';
import { replay, SimDesk, START, type Asked } from '../src/market/desk.ts';
import { cast, dayFor, nameOf, readScene, type Scene, type Take } from '../src/market/scene.ts';
import { SCENES } from '../src/market/scenes.ts';
import { BOTS, play } from '../scripts/scenes.ts';
import { windowOn } from './help.ts';

/** A scene's day with its own companies and no others, which runs in a tenth of the time. */
const small = (take: Take) => makeDay({ ruleset: RULESET, ...dayFor(take) }, { companies: take.names, checkpoints: false });
const open = (scene: Scene, n = 0) => new SimDesk({ scene: scene.id, take: n }, START, small(scene.takes[n]!));
const NUMBER = SCENES.find((s) => s.id === 'trade-the-number')!, RUMOURS = SCENES.find((s) => s.id === 'true-or-false')!, FIRST = NUMBER.takes[0]!, NAME = FIRST.names[0]!;
const buy = (instrument: string, qty: number, side: 'buy' | 'sell' = 'buy') => ({ kind: 'place', order: { instrument, side, type: 'market', product: 'intraday', qty, validity: 'day' } }) as const;
const ready = (desk: SimDesk) => { desk.run(tickAt('15:30')); assert.equal(desk.session.state, 'ready'); return desk; };

test('a scene file that cannot be played is refused, with what is wrong', () => {
  const broken = (change: (s: Scene) => void) => { const s = structuredClone(NUMBER) as Scene; change(s); return () => readScene(s); };
  readScene(structuredClone(NUMBER));
  for (const [change, says] of [
    [(s) => { s.goal = ' '; }, /goal is missing/], [(s) => { s.to = s.from; }, /does not fit in the day/], [(s) => { s.from = '09:00:00'; }, /does not fit in the day/], [(s) => { s.pace[0]!.speed = 20; }, /pace/], [(s) => { s.pace[0]!.at = '10:02:01'; }, /pace/], [(s) => { s.loss = 0; }, /loss/], [(s) => { s.takes = []; }, /no day/],
    [(s) => { s.takes[0]!.names[1] = 'WIPRO'; }, /not a company of this market/], [(s) => { s.takes[0]!.names[1] = NAME; }, /twice/], [(s) => { s.takes[1]!.medals = [5000, 5000, 6000]; }, /medals of day 2 do not rise/], [(s) => { s.takes[0]!.reveal = []; }, /nothing to reveal/],
    [(s) => { s.takes[0]!.lines[0]!.at = '10:30:00'; }, /line 1 of day 1 is out of its place/], [(s) => { s.takes[0]!.lines.reverse(); }, /out of its place/], [(s) => { s.takes[0]!.lines[0]!.size = 3; }, /out of its place/], [(s) => { s.takes[0]!.lines[1]!.story = 1; }, /do not agree/],
    [(s) => { s.takes[0]!.lines[1]!.kind = 'deny'; }, /against the truth/], [(s) => { s.goal = 'Watch {Z}.'; }, /no name for Z/],
  ] as [(s: Scene) => void, RegExp][]) assert.throws(broken(change), says);
});

test('the scenes keep to business, name no real matter, and tell the odds of a source as they are', () => {
  for (const s of SCENES) for (const t of s.takes) for (const text of [s.goal, s.teaches, ...s.story, ...s.tips, ...t.reveal, ...t.lines.flatMap((l) => l.text ?? [])]) {
    assert.doesNotMatch(text, /₹|\brs\b|crore|lakh|fraud|scam|raid|arrest|crime|probe|bribe|death|dead|died|injur|fire|accident|safety|health|recall|\b(mr|ms|mrs)\b/i, text);
    assert.doesNotMatch(cast(text, t), /\{[A-H]\}/);
  }
  const stories = RUMOURS.takes.flatMap((t) => t.lines.filter((l) => l.kind === 'report')), right = (of: typeof stories) => of.filter((l) => l.true).length / of.length;
  // What the scene tells its player of each source has to hold in the scene as well.
  assert.ok(right(stories.filter((l) => l.source === 'wire')) > right(stories.filter((l) => l.source === 'talk')));
  assert.equal(right(stories.filter((l) => l.source === 'talk' && l.size > 1)), 0);
});

test('the right idea earns gold and the wrong one earns nothing, on every day of every scene', () => {
  const plays: Record<string, { right: string; wrong: string }> = { 'trade-the-number': { right: 'reads both', wrong: 'a minute and a half late' }, 'true-or-false': { right: 'weighs the source, then trades the word', wrong: 'believes nothing' }, 'the-opening-drive': { right: 'follows the strongest', wrong: 'fades it' } };
  for (const s of SCENES) for (const [i, t] of s.takes.entries()) {
    const { right, wrong } = plays[s.id]!, medal = (bot: string) => play(s, t, BOTS[s.id]![bot]!, small(t)).session.standing().medal;
    assert.equal(medal(right), 3, `${s.title}, day ${i + 1}`);
    if (s.id !== 'trade-the-number' || i > 0) assert.equal(medal(wrong), 0, `${s.title}, day ${i + 1}`);
    // Doing nothing is no way to a medal.
    if (!i) assert.equal(play(s, t, () => {}, small(t)).session.standing().medal, 0);
  }
});

test('a scene takes orders only while it is on, and runs from its beginning to its end', () => {
  const desk = open(NUMBER), { session, market: { view } } = desk, refused = (says: RegExp) => { const ack = desk.answer(buy(NAME, 10)) as { ok: boolean; refusal: { rule: string; says: string } }; assert.equal(ack.ok, false); assert.equal(ack.refusal.rule, 'scene'); assert.match(ack.refusal.says, says); };
  assert.equal(session.state, 'setting');
  refused(/has not begun/);
  desk.run(tickAt('12:00'));
  assert.equal(session.state, 'ready');
  assert.equal(view.tick, tickAt(NUMBER.from));
  desk.run(600);
  assert.equal(view.tick, tickAt(NUMBER.from), 'it waits for the visitor');
  refused(/press Start/);
  session.begin();
  assert.equal((desk.answer(buy(NAME, 10)) as { ok: boolean }).ok, true);
  desk.run(tickAt('15:30'));
  assert.equal(view.tick, tickAt(NUMBER.to));
  assert.deepEqual([session.state, session.standing().ended], ['over', 'time']);
  refused(/has ended/);
  desk.run(600);
  assert.equal(view.tick, tickAt(NUMBER.to), 'and is over for good');
  assert.equal(desk.asked.length, 1, 'what was refused is not part of the session');
});

test('the score is what the account made after every charge, counted by hand', () => {
  const desk = ready(open(NUMBER)), { session, broker, market: { view } } = desk;
  session.begin();
  desk.run(200);
  desk.answer(buy(NAME, 400));
  desk.run(300);
  desk.answer(buy(NAME, 250, 'sell'));
  desk.run(tickAt('15:30'));
  const { fills, funds, positions } = broker.account(), cash = fills.reduce((a, f) => a + (f.side === 'buy' ? -1 : 1) * f.px * f.qty, 0), held = fills.reduce((a, f) => a + (f.side === 'buy' ? 1 : -1) * f.qty, 0);
  assert.equal(held, 150);
  assert.equal(positions.find((p) => p.qty)!.qty, 150);
  assert.equal(session.standing().score, cash + held * view.quote(NAME).last - funds.charges.total);
  assert.ok(session.standing().deepest <= 0 && funds.charges.total > 0);
  const { score, medal } = session.standing();
  assert.equal(medal, FIRST.medals.filter((m) => score >= m * 100).length);
});

test('a loss as large as the scene allows ends it without a medal, and leaving early keeps what was earned', () => {
  const lost = play(NUMBER, FIRST, BOTS[NUMBER.id]!['against the number']!, small(FIRST)), end = lost.session.standing();
  assert.deepEqual([end.state, end.ended, end.medal], ['over', 'loss', 0]);
  assert.ok(end.score <= -NUMBER.loss! * 100 && lost.market.view.tick < tickAt(NUMBER.to));
  const desk = ready(open(NUMBER)), { session } = desk;
  session.begin();
  desk.run(tickAt('10:05:10') - desk.market.view.tick);
  desk.answer(buy(NAME, 1400));
  while (session.standing().medal < 2) desk.run(5);
  session.end('left');
  assert.deepEqual([session.standing().ended, session.standing().medal], ['left', 2]);
  const before = session.standing();
  desk.run(600);
  assert.deepEqual(session.standing(), before);
});

test('the same orders give the same score, medal and market, however the scene is run', () => {
  const played = play(NUMBER, FIRST, BOTS[NUMBER.id]!['reads both']!, small(FIRST)), opening = { scene: NUMBER.id, take: 0 }, asked = structuredClone(played.asked) as Asked[];
  assert.ok(asked.length >= 3);
  const same = (d: SimDesk) => { assert.deepEqual(d.session.standing(), played.session.standing()); assert.equal(d.market.hash(), played.market.hash()); assert.deepEqual(d.broker.account(), played.broker.account()); };
  same(replay(opening, asked, undefined, small(FIRST)));
  // In real time, at whatever pace the scene and its director set, with a frame that is late now and then.
  const live = open(NUMBER), waiting = [...asked];
  live.serve({ post: () => {}, listen: (on) => { on({ kind: 'hello' }); on({ kind: 'care', cares: { names: [NAME], levels: [] } }); on({ kind: 'direct' }); } });
  for (let i = 0; live.session.state !== 'ready'; i++) live.pass(16);
  live.session.begin();
  for (let i = 0; live.session.standing().state === 'on' && i < 1e6; i++) {
    const next = waiting[0], ahead = next ? next.tick - live.market.view.tick : Infinity;
    if (ahead <= 0) { live.answer(next!.question); waiting.shift(); continue; }
    // Close to an order the clock is stepped, so that it goes in on the very same tick.
    if (ahead <= 12) live.run(1); else live.pass(i % 50 ? 16 : 400);
  }
  same(live);
});

test('the page hears nothing of what is staged until it happens, nor what was true before the end', async () => {
  const desk = open(RUMOURS), take = RUMOURS.takes[0]!, page = await windowOn(desk), heard = () => JSON.stringify(page.sent), known = (text: string) => heard().includes(JSON.stringify(cast(text, take)).slice(1, -1));
  assert.equal(page.play!.scene!.title, RUMOURS.title);
  const quiet = () => { for (const [i, l] of take.lines.entries()) if (l.text) assert.equal(known(l.text), tickAt(l.at) < desk.market.view.tick, `line ${i + 1}`); };
  quiet();
  desk.pass(0);
  while (desk.session.state !== 'ready') desk.pass(16);
  quiet();
  page.play!.begin();
  page.controls!.step(900);
  quiet();
  assert.equal(page.feed.news().filter((h) => take.names.includes(h.instrument ?? '')).length, 4);
  for (const word of ['reveal', '"true"', 'early', 'planted']) assert.ok(!heard().includes(word), word);
  assert.ok(!take.reveal.some(known));
  page.play!.end();
  assert.ok(take.reveal.every(known));
  assert.deepEqual(page.play!.standing().reveal, take.reveal.map((t) => cast(t, take)));
  // What is on the calendar is known from the start, and that is all.
  const number = await windowOn(open(NUMBER));
  assert.ok(number.feed.about.due!.some((d) => d.instrument === NAME && d.what === 'results'));
});

test('a line by word of mouth moves the price and is never printed', async () => {
  const s = SCENES.find((x) => x.id === 'the-opening-drive')!, t = s.takes[0]!, desk = ready(open(s)), page = await windowOn(desk), driven = nameOf('D', t);
  desk.session.begin();
  const from = desk.market.view.quote(driven).last;
  desk.run(tickAt('09:29') - desk.market.view.tick);
  assert.ok(desk.market.view.quote(driven).last / from > 1.012);
  assert.equal(desk.feed.news(0).filter((h) => t.names.includes(h.instrument ?? '')).length, 0);
  assert.equal(page.feed.news().length, 0);
});

test('a scene is played at the visitor’s own desk, and leaves only its medals and their settings there', () => {
  let text: string | null = null;
  const shelf: Shelf = { read: () => text, write: (t) => { text = t; } }, mine: Saved = { ...asMade('ITC'), space: 4, pace: 60, content: { 'w1-1': { choice: '#Metals & Mining' }, own: { name: 'LT', lens: 'Trend' } } };
  mine.arranged = { ...mine.arranged, drawings: { INFY: [{ id: 'a', of: 'level', at: [{ time: 1, price: 100 }] }] }, lists: [{ name: 'Banks', ids: ['SBIN'] }], scans: [{ name: 'Mine', all: [{ left: { fact: 'busy' }, is: 'above', right: 2 }] }], alerts: [{ key: 'a1', on: { of: 'price', id: 'INFY', px: 150_000, way: 'up' } }] };
  shelf.write(JSON.stringify(mine));
  const kept = read(text, 'ITC'), on = sceneShelf(shelf, { names: ['INFY', 'TCS'] } as SceneNow), now = read(on.read(), 'INFY');
  assert.deepEqual([now.space, now.pace, now.groups[1].name, now.arranged.drawings], [1, undefined, 'INFY', {}]);
  assert.deepEqual([now.arranged.scans, now.arranged.alerts], [mine.arranged.scans, []], 'scans come along, and alerts wait at home');
  assert.deepEqual(now.arranged.lists, [{ name: SCENE_LIST, ids: ['INFY', 'TCS'] }, { name: 'Banks', ids: ['SBIN'] }]);
  assert.equal(now.content['w1-1']!.choice, `+${SCENE_LIST}`);
  assert.deepEqual(now.content['own'], { lens: 'Trend' });
  on.write(JSON.stringify({ ...now, groups: asMade('TCS').groups, won: { x: wonAfter(undefined, 2, 900) }, arranged: { ...now.arranged, look: { ...now.arranged.look, theme: 'night' } } }));
  assert.deepEqual(read(text, 'ITC'), { ...kept, won: { x: { medal: 2, score: 900, times: 1 } }, arranged: { ...kept.arranged, look: { ...kept.arranged.look, theme: 'night' } } });
  assert.deepEqual(wonAfter({ medal: 2, score: 900, times: 1 }, 1, 1200), { medal: 2, score: 1200, times: 2 });
  assert.deepEqual(read(JSON.stringify({ ...mine, won: { x: { medal: 4, score: 1, times: 1 }, 'Y!': { medal: 1, score: 1, times: 1 }, z: { medal: 1, score: 'a', times: 1 }, ok: { medal: 1, score: -5, times: 3, more: 1 } } }), 'ITC').won, { ok: { medal: 1, score: -5, times: 3 } });
});
