import { beforeRoll, Checkers, Chess, LEVELS, PRACTICE, ponder, rank, search, unpack, type Net } from '@nepenthe/board-core';
import type { Answer, Ask, Told } from './ask.ts';
import novice from '../../board-core/nets/practice-100.bin?url';
import trained from '../../board-core/nets/practice-10000.bin?url';
import veteran from '../../board-core/nets/practice-300000.bin?url';
import master from '../../board-core/nets/practice-2000000.bin?url';
import seer from '../../board-core/nets/practice-5000000.bin?url';

const files = [novice, trained, veteran, master, seer], loaded: Promise<Net>[] = [];
const net = (stop: number) => (loaded[stop] ??= fetch(files[stop]!).then(async (r) => { if (!r.ok) throw new Error('A saved player did not load.'); return unpack(new Uint8Array(await r.arrayBuffer())); }));
const tell = (t: Told) => postMessage(t);

async function answer(id: number, ask: Ask): Promise<Answer[keyof Answer]> {
  if (ask.do === 'think') {
    const pos = ask.game === 'chess' ? new Chess() : new Checkers();
    for (const m of ask.moves) pos.play(m);
    return search(pos, LEVELS[ask.game][ask.level]!, ask.seed, (step) => tell({ id, step }));
  }
  if (ask.do === 'play') return ponder(ask.stop, await net(ask.stop), ask.board, ask.side, ...ask.roll);
  if (ask.do === 'all') return (await Promise.all(PRACTICE.map((_, i) => net(i)))).map((n, i) => ponder(i, n, ask.board, ask.side, ...ask.roll));
  const best = await net(PRACTICE.length - 1);
  return ask.turns.map(({ board, side, roll, after }) => {
    const luck = rank(best, board, side, ...roll)[0]!.chance - beforeRoll(best, board, side), over = after.slice(side * 25, side * 25 + 25).every((n) => !n);
    const mover = over ? 1 : 1 - beforeRoll(best, after, side ^ 1);
    return { light: side ? 1 - mover : mover, luck };
  });
}
addEventListener('message', (e: MessageEvent<{ id: number; ask: Ask }>) => {
  const { id, ask } = e.data;
  answer(id, ask).then((done) => tell({ id, done }), (error: Error) => tell({ id, failed: error.message }));
});
