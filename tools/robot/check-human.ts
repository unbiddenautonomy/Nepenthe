/**
 * Checks the demonstrations that a person recorded, and prints the table that goes back to them.
 *
 *   npm run check-human -w @nepenthe/robot-school -- path/to/human.json [--write]
 *
 * `--write` puts the ones that replay into `demos/human.json`.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { wrongWith, type Demo } from '../../packages/robot-school/core/demo.ts';
import { LESSONS } from '../../packages/robot-school/core/spec.ts';
import { asFile, tally, toldOf, WANTED } from '../../packages/robot-school/room/record-set.ts';

export interface Line { check: string; found: string; wanted: string; good: boolean | null }
/** The table of the set. `good` is null for what is reported only. */
export function checkSet(raw: readonly unknown[]): { good: Demo[]; dropped: string[]; lines: Line[] } {
  const why = raw.map(wrongWith), good = raw.filter((_, i) => !why[i]) as Demo[], dropped = raw.flatMap((d, i) => (why[i] ? [`${i + 1} (${(d as Partial<Demo> | null)?.lesson ?? '?'} ${(d as Partial<Demo> | null)?.layout ?? '?'}): ${why[i]}`] : []));
  const t = tally(good), seen = good.map(toldOf), moves = good.reduce((sum, d) => sum + d.moves.length, 0), lengths = good.map((d) => d.moves.length / 10).sort((a, b) => a - b), middle = lengths[lengths.length >> 1] ?? 0;
  const share = (a: number, b: number) => (a + b ? a / (a + b) : 0), percent = (v: number) => `${(100 * v).toFixed(0)}%`, between = (v: number) => v >= 0.3 && v <= 0.7;
  const side = share(t.left, t.right), order = share(t.thali, t.spoon), still = seen.reduce((s, x) => s + x.still, 0) / (moves || 1), near = 1 - seen.reduce((s, x) => s + x.stretched, 0) / (moves || 1);
  return { good, dropped, lines: [
    { check: 'Replays to success', found: `${good.length} of ${raw.length}`, wanted: 'All', good: !dropped.length },
    ...LESSONS.map((l): Line => ({ check: `Lesson ${l}`, found: `${t.of[l]}`, wanted: `${WANTED[l]}`, good: t.of[l] >= WANTED[l] })),
    { check: 'Went round the tumbler on the left', found: `${percent(side)} of ${t.left + t.right}`, wanted: '30% to 70%', good: between(side) },
    { check: 'Took the thali first', found: `${percent(order)} of ${t.thali + t.spoon}`, wanted: '30% to 70%', good: between(order) },
    { check: 'Length', found: `a median of ${middle.toFixed(0)} seconds`, wanted: '10 to 25', good: null },
    { check: 'Standing still', found: `${percent(still)} of moves`, wanted: 'Under 5%', good: still < 0.05 },
    { check: 'Pointer within 0.15 of the fingertip', found: `${percent(near)} of moves`, wanted: '95%', good: null },
  ] };
}

if (import.meta.main) {
  const file = process.argv.slice(2).find((a) => !a.startsWith('--'));
  if (!file) throw new Error('Name the file that record mode saved.');
  const { good, dropped, lines } = checkSet(JSON.parse(readFileSync(file, 'utf8')) as unknown[]);
  for (const l of lines) console.log(`${l.good === null ? '      ' : l.good ? 'Good  ' : 'Short '}${l.check.padEnd(40)}${l.found.padEnd(28)}${l.wanted}`);
  if (dropped.length) console.log(`\nLeft out:\n${dropped.join('\n')}`);
  const worst = good.map((d) => ({ d, still: toldOf(d).still / d.moves.length })).filter(({ still }) => still > 0.1).sort((a, b) => b.still - a.still).slice(0, 8);
  if (worst.length) console.log(`\nStood still the most, and worth doing again:\n${worst.map(({ d, still }) => `${d.lesson} ${d.layout}: ${(100 * still).toFixed(0)}% of its moves`).join('\n')}`);
  if (process.argv.includes('--write')) { writeFileSync(new URL('../../packages/robot-school/demos/human.json', import.meta.url), asFile(good)); console.log(`\nWrote ${good.length} to demos/human.json.`); }
}
