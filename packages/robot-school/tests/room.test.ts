import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { episodeOf as smallEpisode, play as playSmall, Run as SmallRun } from '../core/episode.ts';
import { limitOf, PROBLEMS, smallOf, spareOf, startOf, tableOf, takeAway, type Outcome, type Problem } from '../core/feast/game.ts';
import { deeds, MOST_CHANGES, readLink, writeLink } from '../core/feast/link.ts';
import { drive } from '../core/feast/planner.ts';
import { episodeOf, LOOKS, onSmall, play, type Cast, type Episode, type Plan } from '../core/feast/run.ts';
import { edgeGap, gap, others, thing } from '../core/feast/shapes.ts';
import { HEAD, here, PART, snapshot, thingAt, type Table } from '../core/feast/world.ts';
import { KEPT, readFloor, writeFloor } from '../core/floor.ts';
import { start } from '../core/layout.ts';
import { writeLink as writeFirst } from '../core/link.ts';
import { planner as teacher } from '../core/planner.ts';
import { stream } from '../core/rng.ts';
import { LESSONS, METHODS } from '../core/spec.ts';
import { inTheWay, lift, putDown, under, withHeld, write } from '../room/hand.ts';
import { Player, type Why } from '../room/player.ts';
import { readSetting, USUAL } from '../room/setting.ts';
import { ID, CONTROLS, readControl, SIGNALS, Signals } from '../room/site.ts';
import { shipped } from '../scripts/golden.ts';
import { parse } from 'yaml';

/** The small table's planner, at work on the small tables of the room. */
const planner = onSmall(teacher), at = thingAt;
/** Every pair of things on a table, and every thing with the table's edge. */
function nothingOverlaps(w: Table, by: number, says = 'nothing overlaps'): void {
  for (let i = 0; i < w[HEAD.things]!; i++) if (here(w, i)) { const p = thing(w, i); assert.ok(edgeGap(w[HEAD.side]!, p) > -by, says); for (const o of others(w, i)) assert.ok(gap(p, o) > -by, says); }
}

test('the page plays the episode that Node plays, however uneven its clock, and only shows what has happened', () => {
  for (const pace of ['slow', 'live'] as const) {
    const episode = episodeOf({ problem: 'B', layout: 100101, method: 'planner' }), whys: Why[] = []; let end: Outcome | null = null, turn = 0;
    const player = new Player(episode, () => planner, pace, 250, 1, { onPlan: (_p, why) => whys.push(why), onEnd: (o) => { end = o; } });
    while (!end) { player.tick([16, 7, 240, 33, 5000][turn++ % 5]!); const w = player.shown, x = w[HEAD.finger]!; assert.ok(x >= 0 && x <= 1); if (player.phase !== 'over') assert.ok(player.formed >= 0 && player.formed <= 1 && player.since >= 0 && player.since <= LOOKS); }
    assert.deepEqual(end, play(episode, planner)); assert.equal(whys[0], 'the episode began'); assert.ok(whys.slice(1).every((w) => w === 'its moves were carried out')); assert.equal(whys.length, Math.ceil((end as Outcome).moves / episode.carries));
  }
});

test('step by step the table waits at each plan, and a switch of method plans again at once', () => {
  const episode = episodeOf({ problem: 'B', layout: 100102, method: 'planner' }), whys: Why[] = [], player = new Player(episode, () => planner, 'step', 250, 1, { onPlan: (_p, why) => whys.push(why) });
  player.tick(200); assert.ok(!player.waits); player.tick(200); assert.ok(player.waits); player.tick(200); assert.equal(player.run.move, 0);
  episode.switches.push({ move: 0, method: 'planner', steps: 8 }); player.again(false); assert.equal(player.run.steps, 8); assert.deepEqual(whys, ['the episode began', 'the method changed']);
  player.tick(400); player.go(); for (let i = 0; i < 20; i++) player.tick(100); assert.equal(player.run.move, LOOKS); assert.ok(player.waits); assert.equal(whys.length, 2 + LOOKS);
});

test('a thousand random drags leave nothing overlapping, and every episode plays again from its link', () => {
  const next = stream(8); let drags = 0;
  for (let n = 0; drags < 1000; n++) {
    const episode = episodeOf({ problem: LESSONS[n % 4]!, layout: 100000 + (n % 400), method: 'planner' }), player = new Player(episode, () => planner, 'live', 0, 1);
    while (player.phase !== 'over') {
      const { world, move } = player.run;
      if (!player.run.over && next() < 0.12 && episode.changes.length < MOST_CHANGES) {
        const i = Math.floor(next() * 3); player.finish(); drags++;
        const change = here(world, i) ? (i === spareOf(world) && next() < 0.3 ? takeAway(move, i) : putDown(world, move, { ...lift(world, i), x: next(), y: next(), dx: 0, dy: 0 })) : i === spareOf(world) ? putDown(world, move, inTheWay(world)) : null;
        if (write(episode, change, move)) { player.again(true); nothingOverlaps(player.run.world, 0.001); assert.ok(player.run.world.every(Number.isFinite)); }
      }
      player.tick(100);
    }
    const read = readLink(writeLink(episode)); assert.ok(read.ok); assert.deepEqual(play(read.episode, planner), player.run.outcome());
  }
});

test('on a big table too, whatever is dragged about stays apart, and the link plays it again', () => {
  const next = stream(9);
  for (const [n, problem] of (['E', 'F', 'G'] as const).entries()) {
    const episode = episodeOf({ problem, layout: 100000 + n, method: 'planner' }), player = new Player(episode, () => drive, 'fast', 0, 1);
    while (player.run.move < 160) {
      const { world, move } = player.run;
      if (next() < 0.15) {
        const i = Math.floor(next() * world[HEAD.things]!), side = world[HEAD.side]!; player.finish();
        const change = here(world, i) ? (i === spareOf(world) ? takeAway(move, i) : putDown(world, move, { ...lift(world, i), x: side * next(), y: side * next(), dx: 0, dy: 0 })) : putDown(world, move, inTheWay(world));
        if (write(episode, change, move)) { player.again(true); nothingOverlaps(player.run.world, 0.001); }
      }
      player.tick(25);
    }
    player.finish(); const link = writeLink(episode), read = readLink(link); assert.ok(read.ok); assert.ok(deeds(episode.changes).length > 10); assert.deepEqual(read.episode, episode);
    const again = new Player(read.episode, () => drive, 'live', 0, 1, {}, player.run.move); assert.deepEqual(again.run.world, player.run.world);
  }
});

test('the small lessons end on the room\'s own table exactly as they do on the small one, and their first links still play', () => {
  const actors = { flow: shipped('flow'), diffusion: shipped('diffusion'), regression: shipped('regression'), planner: teacher }, cast: Cast = (m) => onSmall(actors[m]);
  for (const [n, method] of METHODS.entries()) for (const lesson of LESSONS) {
    const small = smallEpisode({ lesson, layout: 100200 + n, method }), was = playSmall(small, actors[method]), read = readLink(writeFirst(small)); assert.ok(read.ok); assert.equal(read.episode.problem, lesson);
    const { fingerprint, success, moves, placement, tipped } = play(read.episode, cast); assert.deepEqual({ fingerprint, success, moves, placement, tipped: tipped === 1 }, was);
  }
  for (const lesson of LESSONS) { const w = start(lesson, 100000); if (lesson !== 'A' && lesson !== 'B') assert.deepEqual(smallOf(tableOf(w)), w); }
});

test('a link is refused when it asks for what the table does not have', () => {
  const whole = (some: Partial<Episode>) => writeLink(episodeOf({ problem: 'E', layout: 100000, method: 'flow', ...some })), spare = spareOf(startOf('E', 100000)), place = { move: 3, present: true, x: 0.4, y: 0.4, cos: 1, sin: 0 } as const;
  const why = (link: string) => { const read = readLink(link); return read.ok ? 'fine' : read.why; };
  assert.equal(why(whole({ changes: [{ ...place, thing: spare }] })), 'fine'); assert.equal(why(whole({ changes: [{ ...place, thing: spare + 1 }] })), 'body'); assert.equal(why(whole({ changes: [{ ...place, present: false, thing: 0 }] })), 'away');
  assert.equal(why(whole({ problem: 'A', changes: [{ ...place, thing: 1 }] })), 'body'); assert.equal(why(whole({ changes: [{ ...place, move: limitOf(startOf('E', 100000)), thing: 0 }] })), 'move'); assert.equal(why(whole({ changes: [{ ...place, cos: 0.2, thing: 0 }] })), 'direction');
  assert.equal(why(whole({ steps: 3 })), 'steps'); assert.equal(why(whole({ carries: 17 })), 'carries'); assert.equal(why(whole({}) + 'AAAA'), 'long'); assert.equal(why(whole({ changes: [{ ...place, thing: spare }] }).slice(0, -4)), 'short');
  const next = stream(3); for (let i = 0; i < 3000; i++) { const link = whole({ problem: PROBLEMS[i % PROBLEMS.length]! as Problem }), k = 3 + Math.floor(next() * (link.length - 3)); readLink(link.slice(0, k) + 'ABCDEFGHab_-'[Math.floor(12 * next())]! + link.slice(k + 1)); }
});

test('the same moment: a player that begins at a move has the very table that the first one had there', () => {
  const episode = episodeOf({ problem: 'D', layout: 100310, method: 'planner' }), first = new Player(episode, () => planner, 'live', 0, 1);
  while (first.run.move < 21) first.tick(50); first.finish(); const { world, move } = first.run; assert.ok(write(episode, putDown(world, move, { ...lift(world, 1), x: 0.8, y: 0.2, dx: 0, dy: 0 }), move)); first.again(true);
  const then = snapshot(first.run.world), again = new Player({ ...episode, switches: [{ move, method: 'planner', steps: 8 }] }, () => planner, 'live', 0, 30, {}, move);
  assert.deepEqual(again.run.world, then); assert.equal(again.run.move, move); assert.equal(again.run.steps, 8);
});

test('a hand that lets go while the plan is still forming has done one thing, and the link ends it in the same place', () => {
  const episode = episodeOf({ problem: 'D', layout: 100007, method: 'planner' }); let held: ReturnType<typeof lift> | null = null;
  const player: Player = new Player(episode, () => planner, 'slow', 250, 1, { hand() { const { world, move } = player.run; if (move >= 6 && held) write(episode, putDown(world, move, held), move); } });
  while (player.run.move < 6) player.tick(20);
  held = lift(player.run.world, 0); held.x -= 0.05;
  while (player.run.move < 8 || player.phase !== 'thinking') player.tick(20);
  held.x -= 0.03; const { world, move } = player.run; assert.ok(write(episode, putDown(world, move, held), move)); held = null; player.again(true);
  assert.equal(deeds(episode.changes).length, 1); assert.equal(player.run.world[at(0) + PART.x], episode.changes.at(-1)!.x);
  while (!player.run.over) player.tick(100);
  const read = readLink(writeLink(episode)); assert.ok(read.ok); assert.deepEqual(play(read.episode, planner), player.run.outcome());
});
test('the table goes on while a hand carries something about, and the link plays every moment of it again', () => {
  const next = stream(21);
  for (let n = 0; n < 40; n++) {
    const body = n % 3, episode = episodeOf({ problem: 'D', layout: 100000 + n, method: 'planner' }), from = 3 + Math.floor(20 * next()), long = 10 + Math.floor(280 * next()), turn = 6 * next(); let went = 0, held: ReturnType<typeof lift> | null = null;
    const player: Player = new Player(episode, () => planner, 'live', 0, 1, { hand() {
      const { world, move } = player.run; if (!here(world, body) || move < from || move > from + long) return;
      held ??= lift(world, body); const angle = turn + move / 7, change = putDown(world, move, { ...held, x: 0.5 + 0.45 * Math.cos(angle), y: 0.5 + 0.45 * Math.sin(1.3 * angle), dx: 0, dy: 0 }); assert.ok(write(episode, change, move) || !change);
    } });
    while (player.phase !== 'over') { const { move } = player.run, x = player.run.world[HEAD.finger]!, y = player.run.world[HEAD.finger + 1]!; player.tick(100); if (move >= from && move < from + long) went += Math.hypot(player.run.world[HEAD.finger]! - x, player.run.world[HEAD.finger + 1]! - y); nothingOverlaps(player.run.world, 0.005, 'nothing sinks in'); }
    if (here(startOf('D', episode.layout), body)) { assert.ok(went > 0.05, 'the fingertip goes on'); assert.ok(episode.changes.length > 5 && deeds(episode.changes).length <= 3, `${episode.changes.length} places in ${deeds(episode.changes).length} deeds`); }
    const link = writeLink(episode), read = readLink(link); assert.ok(read.ok); assert.ok(link.length < 1800); assert.deepEqual(read.episode.changes, episode.changes); assert.deepEqual(play(read.episode, planner), player.run.outcome());
    if (episode.changes.length > 5) { const cut = readLink(link.slice(0, -8)); assert.ok(!cut.ok && cut.why === 'short'); }
  }
});

test('a hand takes the nearest thing under it, and a look at it in the hand moves nothing', () => {
  const { world } = new Player(episodeOf({ problem: 'D', layout: 100310, method: 'planner' }), () => planner, 'live', 0, 1).run, before = snapshot(world), x = world[at(2) + PART.x]!, y = world[at(2) + PART.y]!;
  const held = under(world, x + 0.01, y, 0.004)!; assert.equal(held.thing, 2); assert.equal(under(world, world[HEAD.finger]!, world[HEAD.finger + 1]!, 0.001), null);
  const shown = withHeld(world, { ...held, x: 0.5, y: 0.5 }); assert.ok(Math.abs(shown[at(2) + PART.x]! - 0.49) < 1e-9); assert.deepEqual(world, before);
});

test('a recorded episode plays to the same end without its network, and its plans are the ones that were weighed', () => {
  const actor = shipped('flow'), episode = smallEpisode({ lesson: 'B', layout: 100103, method: 'flow' }), run = new SmallRun(episode, () => actor, 30), plans: { move: number; plan: Plan; candidates: number }[] = [];
  while (!run.over) { const plan = run.think(); if (plans.at(-1)?.plan !== plan) plans.push({ move: run.move, plan, candidates: 30 }); run.next(); }
  const file = writeFloor('2026-12-27', [{ about: { link: writeFirst(episode), fingerprint: run.outcome().fingerprint, steps: 4 }, plans }]), floor = readFloor(file), [kept] = floor.episodes;
  assert.deepEqual(playSmall(kept!.episode, kept!.actor), run.outcome()); assert.equal(kept!.fingerprint, run.outcome().fingerprint); assert.equal(floor.recorded, '2026-12-27');
  const world = start('B', 100103), { fan } = kept!.actor.plan(world, world, { seed: 100103, move: 0, steps: 4, candidates: 30 }), was = plans[0]!.plan.fan!;
  for (let k = 0; k <= 4; k++) for (let c = 0; c < KEPT; c++) for (let j = 0; j < 32; j++) { const v = was[(k * 30 + c) * 32 + j]!; if (v > -0.5 && v < 1.5) assert.ok(Math.abs(fan![(k * KEPT + c) * 32 + j]! - v) < 0.0003); }
  assert.throws(() => readFloor(file.slice(0, -3)), /not as long/); assert.throws(() => readFloor(new Uint8Array(9)), /does not begin/);
});

test('a setting that is missing or damaged changes nothing', () => {
  for (const bad of [null, 7, {}, { v: 2, level: 'recorded' }, { v: 1, level: 'x', candidates: { phone: -3, laptop: 1e9 }, thinking: 'never' }]) assert.deepEqual(readSetting(bad), USUAL);
  assert.deepEqual(readSetting(JSON.parse(readFileSync(new URL('../public/setting.json', import.meta.url), 'utf8'))), USUAL);
  assert.deepEqual(readSetting({ v: 1, level: 'recorded', candidates: { phone: 10 }, thinking: 'live' }), { level: 'recorded', candidates: { phone: 10, laptop: 30 }, thinking: 'live', runs: 'recorded' });
});

test('the site hears what is new and nothing twice, and asks only for what the room has', () => {
  const sent: [string, number | string][] = [], signals = new Signals((name, value) => sent.push([name, value]));
  signals.method('flow'); signals.method('flow'); signals.method('planner'); signals.plan(8.44, 0); signals.plan(9, 999); signals.plan(7, 1000);
  signals.outcome({ success: true, tipped: 0 }); signals.outcome({ success: false, tipped: 1 }); signals.outcome({ success: false, tipped: 0 });
  assert.deepEqual(sent, [['method', 'flow'], ['method', 'planner'], ['plan_ms', 8.4], ['plan_ms', 7], ['outcome', 'success'], ['outcome', 'tipped'], ['outcome', 'timeout']]);
  for (const [name, value, want] of [['method', 'regression', { method: 'regression' }], ['steps', 8, { steps: 8 }], ['steps', '2', { steps: 2 }], ['lesson', 'B', { lesson: 'B' }], ['lesson', 'G', { lesson: 'G' }]] as const) assert.deepEqual(readControl({ name, value }), want);
  for (const [name, value] of [['method', 'magic'], ['steps', 16], ['steps', 3], ['lesson', 'Z'], ['colour', 'red'], ['method', 4]] as const) assert.equal(readControl({ name, value }), null);
  assert.equal(readControl({ name: 'steps' }), null);
  const room = parse(readFileSync(new URL('../../../rooms/robot-school.yaml', import.meta.url), 'utf8')) as Record<string, unknown>;
  assert.deepEqual([room['id'], room['signals'], room['controls']], [ID, [...SIGNALS], [...CONTROLS]]);
});
