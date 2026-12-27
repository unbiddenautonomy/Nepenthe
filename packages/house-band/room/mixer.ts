/**
 * What the visitor sets by hand: the tempo, the feel, and how loud each player is. "Ask the band" sets the same things,
 * and has no others.
 */
import type { Feel } from '../core/feel.ts';
import { VOICES, type Mix, type Player, type Voice } from '../core/style.ts';
import { FASTEST, SLOWEST } from '../synth/clock.ts';

export const NAMES: Record<Voice, string> = { kick: 'Kick', clap: 'Clap', hats: 'Hats', hands: 'Hands', bass: 'Bass', chords: 'Chords', tune: 'Tune', yours: 'Yours' };
/** The two ends of each feel, and what a screen reader calls it. */
const ENDS: Record<keyof Feel, [low: string, high: string, name: string]> = { bright: ['Dark', 'Bright', 'Brightness'], space: ['Dry', 'Deep', 'Space'], drums: ['Calm drums', 'Busy', 'Drums'], mood: ['Sad', 'Warm', 'Mood'] };
export const FEELS = Object.keys(ENDS) as (keyof Feel)[];
/** The tempo is in beats a minute. A feel runs from -100 to 100 with 0 as written, and a volume from 0 to 100 with 70 as the band mixed it. */
export type Control = 'tempo' | keyof Feel | Voice;
export const MIXED = 70, FULL = 100;
export const rangeOf = (c: Control): readonly [number, number] => (c === 'tempo' ? [SLOWEST, FASTEST] : (FEELS as string[]).includes(c) ? [-FULL, FULL] : [0, FULL]);
/** The top of a volume is twice as loud as the band mixed it. */
const loudness = (at: number): number => (at / MIXED) ** 2;
const isFeel = (c: Control): c is keyof Feel => (FEELS as string[]).includes(c);
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

/** Fills a slider from where it rests to where it stands. */
function fill(slider: HTMLInputElement, rest: number): void {
  const low = Number(slider.min), place = (v: number) => ((v - low) / (Number(slider.max) - low)) * 100, a = place(rest), b = place(slider.valueAsNumber);
  // The knob's middle never reaches the ends of the track.
  const inset = (at: number) => `calc(${at}% + ${(9 - at * 0.18).toFixed(1)}px)`;
  slider.style.setProperty('--from', a <= 0 ? '0%' : inset(Math.min(a, b))); slider.style.setProperty('--to', inset(Math.max(a, b)));
}
export interface Told { tempo(tempo: number): void; mix(mix: Mix): void; feel(feel: Feel): void }

export class Mixer {
  private readonly at = new Map<Control, number>([...FEELS.map((f) => [f, 0] as const), ...VOICES.map((v) => [v, MIXED] as const)]);
  /** Where each volume stood before it was turned off. */
  private readonly before = new Map<Voice, number>();
  private own = 0; private readonly told: Told; private readonly sliders = new Map<Control, HTMLInputElement>(); private readonly rows = new Map<Voice, HTMLElement>(); private readonly undo = $<HTMLButtonElement>('reset');

  constructor(told: Told) {
    this.told = told;
    const slide = (c: Control, slider: HTMLInputElement, name: string) => {
      const [low, high] = rangeOf(c);
      slider.type = 'range'; slider.min = String(low); slider.max = String(high); slider.ariaLabel = name;
      slider.oninput = () => this.set({ [c]: slider.valueAsNumber }); this.sliders.set(c, slider);
      return slider;
    };
    slide('tempo', $<HTMLInputElement>('tempo'), 'Tempo');
    for (const f of FEELS) {
      const dial = document.createElement('label'), ends = document.createElement('span'), [low, high, name] = ENDS[f];
      dial.className = 'dial'; ends.ariaHidden = 'true'; ends.append(...[low, high].map((t) => { const s = document.createElement('span'); s.textContent = t; return s; }));
      dial.append(ends, slide(f, document.createElement('input'), name)); this.sliders.get(f)!.step = '5'; $('dials').append(dial);
    }
    for (const v of VOICES) {
      const row = document.createElement('div'), name = document.createElement('button'), who = v === 'yours' ? 'your notes' : `the ${NAMES[v].toLowerCase()}`;
      row.className = 'voice'; name.textContent = NAMES[v]; name.ariaLabel = `Turn off ${who}`; name.onclick = () => this.set({ [v]: this.off(v) ? this.back(v) : 0 });
      row.append(name, slide(v, document.createElement('input'), `Volume of ${who}`)); this.rows.set(v, row);
    }
    this.undo.onclick = () => this.rest();
  }
  stands(c: Control): number { return this.at.get(c)!; }
  get tempo(): number { return this.stands('tempo'); }
  get feel(): Feel { return Object.fromEntries(FEELS.map((f) => [f, this.stands(f) / FULL])) as unknown as Feel; }
  get mix(): Mix { return Object.fromEntries(VOICES.map((v) => [v, loudness(this.stands(v))])); }
  /** Whether a voice is turned off. */
  off(voice: Voice): boolean { return !this.stands(voice); }
  /** The volume a voice comes back at. */
  back(voice: Voice): number { return this.before.get(voice) ?? MIXED; }
  /** Another track brings its own tempo. The feel and the volumes stay as the visitor left them. */
  track(tempo: number): void { this.own = tempo; this.at.set('tempo', tempo); this.show(); }
  /** The controls for the players in one part of the paper. The visitor's notes share the tune's. */
  controls(player: Player): HTMLElement[] { return (player === 'tune' ? ['tune', 'yours'] as const : [player]).map((v) => this.rows.get(v)!); }
  /** Puts the tempo, the feel and every volume back. */
  rest(): void { this.set(Object.fromEntries([...this.at.keys()].map((c) => [c, this.home(c)]))); }

  set(to: Partial<Record<Control, number>>): void {
    const moved = (Object.entries(to) as [Control, number][]).filter(([c, v]) => v !== this.stands(c));
    for (const [c, v] of moved) { if (!v && c !== 'tempo' && !isFeel(c)) this.before.set(c, this.stands(c)); this.at.set(c, v); }
    this.show();
    const names = moved.map(([c]) => c);
    if (names.includes('tempo')) this.told.tempo(this.tempo);
    if (names.some(isFeel)) this.told.feel(this.feel);
    if (names.some((c) => c !== 'tempo' && !isFeel(c))) this.told.mix(this.mix);
  }
  private home(c: Control): number { return c === 'tempo' ? this.own : isFeel(c) ? 0 : MIXED; }
  private show(): void {
    this.undo.disabled = [...this.at].every(([c, v]) => v === this.home(c)); $('bpm').textContent = `${this.tempo} BPM`;
    for (const [c, slider] of this.sliders) {
      const at = this.stands(c);
      slider.value = String(at); fill(slider, c === 'tempo' || isFeel(c) ? this.home(c) : 0);
      slider.ariaValueText = c === 'tempo' ? `${at} beats a minute` : isFeel(c) ? (at ? `${ENDS[c][at < 0 ? 0 : 1].toLowerCase()}, ${Math.abs(at)}%` : 'as written') : at ? `${Math.round((at / MIXED) * 100)}%` : 'off';
    }
    for (const [v, row] of this.rows) row.firstElementChild!.ariaPressed = String(this.off(v));
  }
}
