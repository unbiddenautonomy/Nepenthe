/**
 * Plays out the chains of three requests in ask/data/chains.txt, and says where each one ends.
 *   node scripts/chains.ts [--model file]
 */
import { readFileSync } from 'node:fs';
import { History } from '../ask/history.ts';
import { written } from '../ask/moves.ts';
import type { Reader } from '../ask/read.ts';
import { PLAYERS, type Player } from '../core/style.ts';
import { trackOf } from '../core/track.ts';
import { asWritten, stands, type Control } from '../core/version.ts';
import { house } from '../styles/house.ts';
import { loadReader } from './ask.ts';

const DRUMS: readonly Player[] = ['kick', 'clap', 'hats'], homeOf = (number: number) => { const { tempo, flavour } = trackOf(number, house); return { own: tempo, flavour }; };
/** Every chain that ends somewhere a person would not have it, with what the band did. */
export function strayed(reader: Reader, number = 3): string[] {
  return readFileSync(new URL('../ask/data/chains.txt', import.meta.url), 'utf8').split('\n').filter((l) => l && !l.startsWith('#')).flatMap((line) => {
    const [says, wants] = line.split(' | ') as [string, string], past = new History(asWritten(number), '', homeOf), did: string[] = [];
    for (const words of says.split(' > ')) {
      const { moves } = reader.read(words); did.push(written(moves));
      if (moves.some((m) => m.target === 'undo')) past.go(past.at - 1); else past.do(past.see(moves, words));
    }
    const { version, home } = past, wrong = wants.split(';').filter((want) => {
      const [what, a, b] = want.trim().split(' ') as [string, string, string];
      if (what === 'sound') return (version.lineup.sounds[a as 'bass'] ?? home.flavour[a as 'bass']) !== b;
      if (what === 'rolled') return (a === 'beat' ? DRUMS : PLAYERS.filter((p) => p === a)).some((p) => (version.lineup.rolls[p] ?? 0) !== Number(b));
      const at = stands(version, what as Control, home.own) - (what === 'tempo' ? home.own : 0);
      return at < Number(a) || at > Number(b);
    });
    return wrong.length ? [`${says}  read as ${did.join(' > ')}  and missed ${wrong.join(';')}`] : [];
  });
}
if (process.argv[1] === new URL(import.meta.url).pathname) { const wrong = strayed(loadReader()); console.log(`${wrong.length} chains end in the wrong place.${wrong.map((w) => `\n${w}`).join('')}`); }
