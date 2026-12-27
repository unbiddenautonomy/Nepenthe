/** What the visitor sets by hand: the tempo, and how loud each player is. A volume at zero is a player turned off. */
import { VOICES, type Mix, type Player, type Voice } from '../core/style.ts';
import { FASTEST, SLOWEST } from '../synth/clock.ts';

export const NAMES: Record<Voice, string> = { kick: 'Kick', clap: 'Clap', hats: 'Hats', hands: 'Hands', bass: 'Bass', chords: 'Chords', tune: 'Tune', yours: 'Yours' };
/** Where a volume stands when it is as the band mixed it, on a slider that runs from 0 to 100. The top is twice as loud. */
const MIXED = 70, TOP = 100;
const loudness = (at: number): number => (at / MIXED) ** 2;
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

export class Mixer {
  tempo = 0;
  private own = 0; private readonly at = new Map<Voice, number>(VOICES.map((v) => [v, MIXED])); private readonly before = new Map<Voice, number>();
  private readonly told: { tempo(tempo: number): void; mix(mix: Mix): void };
  private readonly rows = new Map<Voice, HTMLElement>(); private readonly bar = $<HTMLInputElement>('tempo'); private readonly undo = $<HTMLButtonElement>('reset');

  constructor(told: { tempo(tempo: number): void; mix(mix: Mix): void }) {
    this.told = told;
    this.bar.min = String(SLOWEST); this.bar.max = String(FASTEST);
    this.bar.oninput = () => { this.tempo = this.bar.valueAsNumber; this.show(); told.tempo(this.tempo); };
    this.undo.onclick = () => { this.tempo = this.own; for (const v of VOICES) this.at.set(v, MIXED); this.show(); told.tempo(this.tempo); told.mix(this.mix); };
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
    this.bar.value = String(this.tempo); this.bar.ariaValueText = `${this.tempo} beats a minute`; $('bpm').textContent = `${this.tempo} BPM`;
    this.undo.disabled = this.tempo === this.own && [...this.at.values()].every((v) => v === MIXED);
    for (const [v, row] of this.rows) {
      const [name, slider] = row.children as unknown as [HTMLButtonElement, HTMLInputElement], at = this.at.get(v)!;
      name.ariaPressed = String(!at); slider.value = String(at); slider.ariaValueText = at ? `${Math.round((at / MIXED) * 100)}%` : 'off';
    }
  }
}
