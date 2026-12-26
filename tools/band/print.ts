/**
 * Prints any bars of a track as text, one line for each player.
 *   node tools/band/print.ts H-7K3F [first bar] [how many] [flavour]
 */
import { compose, explain, type Bar, type Note } from '../../packages/house-band/core/composer.ts';
import { keyName, modulo, noteName } from '../../packages/house-band/core/harmony.ts';
import { readLink, trackName } from '../../packages/house-band/core/link.ts';
import { PLAYERS } from '../../packages/house-band/core/style.ts';
import { trackOf, type Track } from '../../packages/house-band/core/track.ts';
import { house } from '../../packages/house-band/styles/house.ts';

/** Reads a catalogue number as it is printed, such as H-7K3F. */
export function numberFrom(name: string): number {
  const link = readLink(name.replace(/^h-/i, 'h1-'));
  if (!link) throw new Error(`${name} is not a catalogue number. They look like H-7K3F.`);
  return link.number;
}
const named = ({ key }: Track, pitch: number) => {
  const up = modulo(pitch - key.root, 12), step = key.scale.steps.indexOf(up);
  return step < 0 ? noteName(key, 6, 1) : noteName(key, step);
};
const MARKS: Partial<Record<Note['sound'], string>> = { kick: '●', clap: '×', rim: '·', closed: '-', open: 'o', shaker: '', crash: '*', rise: '/', low: 'L', high: 'H', slap: 'S', touch: 't' };

export function barText(track: Track, bar: Bar): string {
  const lines = [`Bar ${bar.bar + 1}  ${bar.section}  ${bar.chord.name}  energy ${bar.energy.toFixed(2)}  filter ${bar.filter.map((f) => f.toFixed(2)).join(' to ')}`];
  for (const player of PLAYERS) {
    const cells = Array.from({ length: 16 }, () => '');
    for (const n of bar.notes) if (n.player === player && n.sound !== 'pad') {
      if (player === 'chords') cells[n.step] = '▮'; else cells[n.step] += MARKS[n.sound] ?? named(track, n.key);
    }
    const pad = bar.notes.filter((n) => n.sound === 'pad').map((n) => named(track, n.key)).join(' '), stab = bar.notes.filter((n) => n.sound === 'stab').slice(0, 4).map((n) => named(track, n.key)).join(' ');
    if (cells.some(Boolean) || (player === 'chords' && pad)) lines.push(`  ${player.padEnd(7)}|${cells.map((c, i) => (i % 4 === 0 && i ? '|' : '') + (c || '.').padEnd(3)).join('')}|${player === 'chords' ? ` ${stab || pad}${pad ? ' held' : ''}` : ''}`);
  }
  return lines.join('\n');
}

if (import.meta.main) {
  const [name = 'H-7K3F', first = '1', count = '8', flavour] = process.argv.slice(2), track = trackOf(numberFrom(name), house, flavour);
  console.log(`${trackName('h', track.number)}  ${keyName(track.key)}  ${track.tempo} BPM  swing ${track.swing}%  ${track.flavour.name}`);
  const bars = Array.from({ length: Number(count) }, (_, i) => compose(track, Number(first) - 1 + i));
  for (const bar of bars) console.log(`\n${barText(track, bar)}`);
  const seen = new Set<string>();
  console.log('\nWhy, one of each:');
  for (const bar of bars) for (const n of bar.notes) if (!seen.has(n.player + n.why + n.sound)) { seen.add(n.player + n.why + n.sound); console.log(`  ${explain(track, bar, n)}`); }
}
