import assert from 'node:assert/strict';
import { test } from 'node:test';
import { episodeOf, play, type Outcome } from '../core/episode.ts';
import { planner } from '../core/planner.ts';
import { AT } from '../core/world.ts';
import { Player, type Why } from '../room/player.ts';

test('the page plays the episode that Node plays, however uneven its clock, and only shows what has happened', () => {
  for (const pace of ['slow', 'live'] as const) {
    const episode = episodeOf({ lesson: 'B', layout: 100101, method: 'planner' }), whys: Why[] = []; let end: Outcome | null = null, turn = 0;
    const player = new Player(episode, () => planner, pace, 250, 1, { onPlan: (_p, why) => whys.push(why), onEnd: (o) => { end = o; } });
    while (!end) { player.tick([16, 7, 240, 33, 5000][turn++ % 5]!); const w = player.shown, x = w[AT.finger]!; assert.ok(x >= 0 && x <= 1); if (player.phase !== 'over') assert.ok(player.formed >= 0 && player.formed <= 1 && player.carried >= 0 && player.carried <= episode.carries); }
    assert.deepEqual(end, play(episode, planner)); assert.equal(whys[0], 'the episode began'); assert.ok(whys.slice(1).every((w) => w === 'its moves were carried out')); assert.equal(whys.length, Math.ceil((end as Outcome).moves / 8));
  }
});

test('step by step the table waits at each plan, and a switch of method plans again at once', () => {
  const episode = episodeOf({ lesson: 'B', layout: 100102, method: 'planner' }), whys: Why[] = [], player = new Player(episode, () => planner, 'step', 250, 1, { onPlan: (_p, why) => whys.push(why) });
  player.tick(200); assert.ok(!player.waits); player.tick(200); assert.ok(player.waits); player.tick(200); assert.equal(player.run.move, 0);
  episode.switches.push({ move: 0, method: 'planner', steps: 8 }); player.again(false); assert.equal(player.run.steps, 8); assert.deepEqual(whys, ['the episode began', 'the method changed']);
  player.tick(400); player.go(); for (let i = 0; i < 20; i++) player.tick(100); assert.equal(player.run.move, 8); assert.ok(player.waits);
});
