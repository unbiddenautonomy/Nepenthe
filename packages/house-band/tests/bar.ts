/** What every bar has to pass, whoever plays it and whatever the visitor asked for. */
import assert from 'node:assert/strict';
import type { Bar } from '../core/composer.ts';
import { belongs } from '../core/harmony.ts';
import type { Track } from '../core/track.ts';

export const where = (t: Track, b: Bar) => `${t.number} ${t.flavour.name} bar ${b.bar + 1}`;

/** Fails on a wrong note, and says whether the tune used the raised seventh. */
export function checkBar(t: Track, b: Bar, lanes: ReadonlySet<number>): boolean {
  const kicks = new Set(b.notes.filter((n) => n.sound === 'kick').map((n) => n.step)), seen = new Set<string>(), stacks = new Map<number, number[]>();
  let raised = false;
  for (const n of b.notes) {
    const id = `${n.sound} ${n.step} ${n.key}`;
    if (!(Number.isInteger(n.loud) && n.loud >= 1 && n.loud <= 127 && n.step >= 0 && n.step < 16 && n.length >= 1)) assert.fail(`${where(t, b)}: ${id} has a bad number`);
    if (seen.has(id)) assert.fail(`${where(t, b)} plays ${id} twice`);
    seen.add(id);
    if (n.player === 'bass') {
      if (kicks.has(n.step)) assert.fail(`${where(t, b)}: the bass is on the kick at ${n.step}`);
      if (n.why !== 'step' && !belongs(t.key, b.chord, n.key)) assert.fail(`${where(t, b)}: ${n.key} is not in ${b.chord.name}`);
    }
    if (n.player === 'chords' && !(belongs(t.key, b.chord, n.key) && n.key >= 53 && n.key <= 76)) assert.fail(`${where(t, b)}: ${n.key} in ${b.chord.name}`);
    if (n.sound === 'stab') stacks.set(n.step, [...(stacks.get(n.step) ?? []), n.key]);
    if (n.player === 'tune' && !lanes.has(n.key)) {
      if (!(b.chord.raised && lanes.has(n.key - 1))) assert.fail(`${where(t, b)}: ${n.key} is on no lane`);
      raised = true;
    }
  }
  for (const s of stacks.values()) if (s.length !== 4 || s[1]! - s[0]! < 2) assert.fail(`${where(t, b)}: ${s.join(' ')} is muddy`);
  return raised;
}
