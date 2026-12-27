/** What the visitor sets by hand: the tempo, the feel, and how loud each player is. A volume at zero is a player turned off. */
import { AS_WRITTEN, type Feel } from '../core/feel.ts';
import { VOICES, type Mix, type Player, type Voice } from '../core/style.ts';
import { FASTEST, SLOWEST } from '../synth/clock.ts';

export const NAMES: Record<Voice, string> = { kick: 'Kick', clap: 'Clap', hats: 'Hats', hands: 'Hands', bass: 'Bass', chords: 'Chords', tune: 'Tune', yours: 'Yours' };
/** Where a volume stands when it is as the band mixed it, on a slider that runs from 0 to 100. The top is twice as loud. */
const MIXED = 70, TOP = 100;
const loudness = (at: number): number => (at / MIXED) ** 2;
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
/** The two ends of each feel, and what a screen reader calls it. */
const ENDS: Record<keyof Feel, [low: string, high: string, name: string]> = { bright: ['Dark', 'Bright', 'Brightness'], space: ['Dry', 'Deep', 'Space'], drums: ['Calm drums', 'Busy', 'Drums'], mood: ['Sad', 'Warm', 'Mood'] };
const FEELS = Object.keys(ENDS) as (keyof Feel)[], FULL = 100;
/** Fills a slider from where it rests to where it stands. */
function fill(slider: HTMLInputElement, rest: number): void {
  const low = Number(slider.min), place = (v: number) => ((v - low) / (Number(slider.max) - low)) * 100, a = place(rest), b = place(slider.valueAsNumber);
  // The knob's middle never reaches the ends of the track.
  const inset = (at: number) => `calc(${at}% + ${(9 - at * 0.18).toFixed(1)}px)`;
  slider.style.setProperty('--from', a <= 0 ? '0%' : inset(Math.min(a, b))); slider.style.setProperty('--to', inset(Math.max(a, b)));
}
export interface Told { tempo(tempo: number): void; mix(mix: Mix): void; feel(feel: Feel): void }

export class Mixer {
  tempo = 0; feel: Feel = AS_WRITTEN;
  private own = 0; private readonly at = new Map<Voice, number>(VOICES.map((v) => [v, MIXED])); private readonly before = new Map<Voice, number>();
  private readonly told: Told; private readonly dials = new Map<keyof Feel, HTMLInputElement>();
  private readonly rows = new Map<Voice, HTMLElement>(); private readonly bar = $<HTMLInputElement>('tempo'); private readonly undo = $<HTMLButtonElement>('reset');

  constructor(told: Told) {
    this.told = told;
    this.bar.min = String(SLOWEST); this.bar.max = String(FASTEST);
    this.bar.oninput = () => { this.tempo = this.bar.valueAsNumber; this.show(); told.tempo(this.tempo); };
    this.undo.onclick = () => { this.tempo = this.own; this.feel = AS_WRITTEN; for (const v of VOICES) this.at.set(v, MIXED); this.show(); told.tempo(this.tempo); told.mix(this.mix); told.feel(this.feel); };
    for (const f of FEELS) {
      const dial = document.createElement('label'), ends = document.createElement('span'), slider = document.createElement('input'), [low, high, name] = ENDS[f];
      dial.className = 'dial'; ends.ariaHidden = 'true'; ends.append(...[low, high].map((t) => { const s = document.createElement('span'); s.textContent = t; return s; }));
      slider.type = 'range'; slider.min = String(-FULL); slider.max = String(FULL); slider.step = '5'; slider.ariaLabel = name;
      slider.oninput = () => { this.feel = { ...this.feel, [f]: slider.valueAsNumber / FULL }; this.show(); told.feel(this.feel); };
      dial.append(ends, slider); this.dials.set(f, slider); $('dials').append(dial);
    }
    for (const v of VOICES) {
      const row = document.createElement('div'), name = document.createElement('button'), slider = document.createElement('input'), who = v === 'yours' ? 'your notes' : `the ${NAMES[v].toLowerCase()}`;
      row.className = 'voice'; name.textContent = NAMES[v]; name.ariaLabel = `Turn off ${who}`;
      name.onclick = () => { const now = this.at.get(v)!; if (now) this.before.set(v, now); this.set(v, now ? 0 : this.before.get(v) ?? MIXED); };
      slider.type = 'range'; slider.max = String(TOP); slider.ariaLabel = `Volume of ${who}`; slider.oninput = () => this.set(v, slider.valueAsNumber);
      row.append(name, slider); this.rows.set(v, row);
    }
  }
  get mix(): Mix { return Object.fromEntries([...this.at].map(([v, at]) => [v, loudness(at)])); }
  /** Whether a voice is turned off. */
  off(voice: Voice): boolean { return !this.at.get(voice); }
  /** Another track brings its own tempo. The volumes stay as the visitor left them. */
  track(tempo: number): void { this.own = this.tempo = tempo; this.show(); }
  /** The controls for the players in one part of the paper. The visitor's notes share the tune's. */
  controls(player: Player): HTMLElement[] { return (player === 'tune' ? ['tune', 'yours'] as const : [player]).map((v) => this.rows.get(v)!); }

  private set(voice: Voice, at: number): void { this.at.set(voice, at); this.show(); this.told.mix({ [voice]: loudness(at) }); }
  private show(): void {
    this.bar.value = String(this.tempo); fill(this.bar, this.own); this.bar.ariaValueText = `${this.tempo} beats a minute`; $('bpm').textContent = `${this.tempo} BPM`;
    this.undo.disabled = this.tempo === this.own && FEELS.every((f) => !this.feel[f]) && [...this.at.values()].every((v) => v === MIXED);
    for (const [f, slider] of this.dials) {
      const at = Math.round(this.feel[f] * FULL), [low, high] = ENDS[f];
      slider.value = String(at); fill(slider, 0); slider.ariaValueText = at ? `${(at < 0 ? low : high).toLowerCase()}, ${Math.abs(at)}%` : 'as written';
    }
    for (const [v, row] of this.rows) {
      const [name, slider] = row.children as unknown as [HTMLButtonElement, HTMLInputElement], at = this.at.get(v)!;
      name.ariaPressed = String(!at); slider.value = String(at); fill(slider, 0); slider.ariaValueText = at ? `${Math.round((at / MIXED) * 100)}%` : 'off';
    }
  }
}
