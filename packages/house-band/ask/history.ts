/**
 * Everything a visitor has done, one step for each change, so that any earlier point can be gone back to and the last
 * change can be talked about: "more", "too much", "the other way", "another one".
 */
import { PLAYERS, type Player, type Voice } from '../core/style.ts';
import { MIXED, stands, type Version } from '../core/version.ts';
import { describe, diff, follow, isSame, listed, make, plays, restore, senseOf, type Change, type Done, type Home, type Sense } from './change.ts';
import type { AskedVoice, Move } from './moves.ts';

export interface Step {
  version: Version; text: string;
  /** What moved it. One slider moved twice running is one step. */
  by: string;
  sense: Sense | null;
}
export interface Outcome extends Done {
  sense: Sense | null;
  /** They asked for more or less of something, and nothing has been changed yet. */
  lost: boolean;
}
const MOST = 40;
/** Said on its own, each of these is about whatever was changed last. */
const ANOTHER = /^(no,? )?(try |give me |show me )?(another|another one|a different one|different one|one more|next one|a new one)( please)?$/i, LOUD = /^(?:no,? |still |and |now |way |much |a (?:bit|little) |it'?s |thats? )*(too loud|too quiet|louder|quieter|softer)(?: (?:please|now|still))?$/i;

export class History {
  steps: Step[]; at = 0;
  /** The parts that a roll for everybody passes over. */
  readonly pins = new Set<Player>();
  private readonly homeOf: (number: number) => Home;
  constructor(version: Version, text: string, homeOf: (number: number) => Home) { this.homeOf = homeOf; this.steps = [{ version, text, by: '', sense: null }]; }
  get version(): Version { return this.steps[this.at]!.version; }
  get home(): Home { return this.homeOf(this.version.number); }
  /** The volume a voice comes back at, which is the last one it had. */
  back = (voice: Voice): number => { for (let i = this.at; i >= 0; i--) { const v = stands(this.steps[i]!.version, voice, 0); if (v) return v; } return MIXED; };

  /** Adds a change. Whatever had been taken back before it is let go. */
  push(version: Version, by = '', text?: string, sense?: Sense | null): void {
    const last = this.steps[this.at]!, merged = !!by && last.by === by && this.at > 0, from = merged ? this.steps[this.at - 1]!.version : last.version, turned = version.number !== from.number;
    this.steps.length = this.at + 1;
    if (!turned && isSame(diff(from, version, this.home))) { if (merged) { this.steps.pop(); this.at--; } return; }
    const step: Step = { version, text: text ?? listed(describe(from, version, this.home)), by, sense: sense === undefined ? (turned ? null : senseOf(from, version, this.home)) : sense };
    if (merged) this.steps[this.at] = step; else { this.steps.push(step); if (this.steps.length > MOST) this.steps.shift(); this.at = this.steps.length - 1; }
  }
  go(at: number): void { this.at = Math.max(0, Math.min(this.steps.length - 1, at)); }

  /** What an answer would do. Nothing is done yet. `first` is what the visitor's own words have already come to. */
  see(moves: readonly Move[], words: string, first: readonly Change[] = []): Outcome {
    const { home, version, pins, back } = this, start = first.at(-1)?.to ?? version, last = this.steps[this.at]!.sense, said = words.trim().replace(/[.!]+$/, '');
    const other = ANOTHER.test(said) && !!last && last.what.rolls.length + last.what.sounds.length > 0, loud = LOUD.exec(said), player = loud && last && this.lastPlayer(last);
    if (other) moves = [{ target: 'more', way: 'do', size: 'plain', sure: 1 }];
    else if (player) moves = [{ target: player, way: /quiet$|louder/i.test(loud[1]!) ? 'up' : 'down', size: /\b(bit|little)\b/i.test(said) ? 'little' : 'plain', sure: 1 }];
    const after = moves.find((m) => m.target === 'more' || m.target === 'less' || m.target === 'flip');
    if (!after || first.length) { const done = make(moves, start, home, pins, back); return { ...done, changes: [...first, ...done.changes], lost: false, sense: isSame(diff(version, done.version, home)) ? last : senseOf(version, done.version, home) }; }
    const way = after.target as 'more' | 'less' | 'flip', canFollow = !!last && (Object.keys(last.by).length || last.what.rolls.length || last.what.sounds.length);
    const next = canFollow ? follow(version, last, way, after.size, home) : null, done = make(moves, next?.version ?? version, home, pins, back);
    if (!next || !last) return { ...done, lost: true, sense: last };
    const from = way === 'less' ? last.origin : version, what = listed(['', ...describe(from, next.version, home)]).slice(2), moved = !isSame(diff(version, next.version, home));
    const text = !moved ? 'That is as far as it goes' : `${{ more: last.what.rolls.length || last.what.sounds.length ? 'Another one' : 'More', less: 'Less', flip: 'The other way' }[way]}${what ? `: ${what}` : ''}`;
    return { ...done, lost: false, changes: [{ text, from: version, to: next.version }, ...done.changes], sense: done.changes.length ? senseOf(version, done.version, home) : next.sense };
  }
  /** Makes it so. Going to another place or another track, and undoing, are left to whoever asked. */
  do(outcome: Outcome): void {
    for (const p of outcome.keeps) this.pins.add(p);
    this.push(outcome.version, '', listed(outcome.changes.map((c) => c.text)), outcome.sense);
  }
  /** Takes back one part of the last change, and leaves the others. */
  undoOne({ from, to }: Change): void { const d = diff(from, to, this.home); this.push(restore(this.version, from, { ...d, track: false }, this.home), '', `Taken back: ${listed(['', ...describe(from, to, this.home)]).slice(2)}`, this.steps[this.at]!.sense); }
  /** The one player the last change was about. */
  private lastPlayer({ by, what }: Sense): AskedVoice | null {
    const touched = new Set<string>([...Object.keys(by).map((c) => c.replace('Busy', '')), ...what.rolls, ...what.sounds, ...(what.hands ? ['hands'] : [])]), all = [...touched].filter((p) => p === 'yours' || (PLAYERS as readonly string[]).includes(p)), drums = ['kick', 'clap', 'hats'].every((d) => touched.has(d));
    return all.length !== touched.size || !all.length ? null : all.length === 1 ? (all[0] as Voice) : drums && all.every((p) => ['kick', 'clap', 'hats', 'hands'].includes(p)) ? 'beat' : null;
  }
  /** Whether a voice has anything to play now. */
  plays(voice: Voice): boolean { return plays(this.version, this.home, voice); }
}
