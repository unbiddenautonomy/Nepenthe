/**
 * Plays one whole game of each kind against the strongest bot on the site that is online, and checks every answer of the
 * bot against the one worked out here. After the games it waits for the 3D board. ADDRESS replaces the address in site.yaml.
 */
import assert from 'node:assert/strict';
import { LEVELS, PRACTICE } from '@nepenthe/board-core';
import { loadAll } from '../../../src/lib/load.ts';
import { openSite } from './open.ts';
import { playOn, start } from './player.ts';

const address = process.env.ADDRESS ?? loadAll().address, site = await openSite(undefined, address);
let failed = false;
const games = ([['chess', 61, 0, LEVELS.chess.length - 1, 'Strong'], ['checkers', 62, 1, LEVELS.checkers.length - 1, 'Strong'], ['backgammon', 63, 0, PRACTICE.length - 1, '5M']] as const).map(async ([game, seed, you, level, bot]) => {
  const t = Date.now();
  try {
    const p = await site.page(`?check&view=flat#${start(game, seed, level, you)}`, { reducedMotion: 'reduce' });
    assert.equal(await p.locator('.slot:not([inert]) .board').count(), 1);
    const { turns, result } = await playOn(p, { game, seed, level, you });
    assert.deepEqual(p.errors, []);
    console.log(`pass  ${game} against ${bot}: ${turns} turns, ${result?.winner === null ? 'a draw' : result?.winner === you ? 'the bot lost' : 'the bot won'} (${result?.reason}), ${((Date.now() - t) / 1000).toFixed(0)} s`);
    await p.context().close();
  } catch (e) { failed = true; console.log(`FAIL  ${game} against ${bot}\n      ${(e as Error).message}`); }
});
await Promise.all(games);
for (const [name, options] of [['a laptop', {}], ['a phone', { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }]] as const) try {
  const t = Date.now(), p = await site.page('?check&view=3d', options);
  await p.waitForSelector('main.solid', { timeout: 60_000 });
  assert.deepEqual(p.errors, []);
  console.log(`pass  the 3D board is up on ${name} after ${((Date.now() - t) / 1000).toFixed(1)} s, drawn without a graphics card`);
  await p.context().close();
} catch (e) { failed = true; console.log(`FAIL  the 3D board on ${name}\n      ${(e as Error).message}`); }
await site.close();
console.log(failed ? `Something is wrong at ${address}` : `All passed at ${address}`);
process.exit(failed ? 1 : 0);
