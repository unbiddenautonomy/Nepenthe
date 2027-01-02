/** Everything a visitor works by hand: the faders, and for each player a volume, a dice, a pin and an instrument. Words move the same controls, and no others. */
import { diff, give, NAMES, plays, roll, SOUND_NAMES, soundOf } from '../ask/change.ts';
import { CHANGERS, SOUNDS, type Changer } from '../core/lineup.ts';
import { PLAYERS, VOICES, type Player, type Voice } from '../core/style.ts';
import { asWritten, CONTROLS, isFeel, MIXED, rangeOf, stands, usual, type Control, type Version } from '../core/version.ts';
import type { Desk } from './desk.ts';
import { $, button, hold, icon, make } from './page.ts';

const DIALS = ['bright', 'space', 'drums', 'mood', 'pump'] as const, BUSY: Record<Changer, Control> = { bass: 'bassBusy', chords: 'chordsBusy', tune: 'tuneBusy' };
/** The two ends of each fader, and what a screen reader calls it. */
const ENDS: Record<Exclude<Control, Voice | 'tempo'>, [low: string, high: string, name: string]> = {
  bright: ['Dark', 'Bright', 'Brightness'], space: ['Dry', 'Deep', 'Space'], drums: ['Calm drums', 'Busy', 'Drums'], mood: ['Sad', 'Warm', 'Mood'], pump: ['No pump', 'Pump', 'Pump'],
  bassBusy: ['Simple', 'Busy', 'How busy the bass is'], chordsBusy: ['Simple', 'Busy', 'How busy the chords are'], tuneBusy: ['Simple', 'Busy', 'How busy the tune is'],
};
const whose = (v: Voice) => (v === 'yours' ? 'your notes' : v === 'hands' ? 'the hand drums' : `the ${NAMES[v].toLowerCase()}`);
/** Where a slider's knob stands, along its track. The knob's middle never reaches the ends. */
const spot = (at: number, [low, high]: readonly [number, number]): string => { const p = ((at - low) / (high - low)) * 100; return `calc(${p.toFixed(2)}% + ${(9 - p * 0.18).toFixed(1)}px)`; };

export class Controls {
  private readonly desk: Desk; private readonly sliders = new Map<Control, HTMLInputElement>(); private readonly rows = new Map<Voice, HTMLElement[]>();
  private readonly names = new Map<Voice, HTMLButtonElement>(); private readonly dice = new Map<Player, HTMLButtonElement>(); private readonly pins = new Map<Player, HTMLButtonElement>(); private readonly picks = new Map<Changer, HTMLSelectElement>();

  constructor(desk: Desk, begin: (paused: boolean) => void) {
    this.desk = desk;
    $('dials').append(this.dial('Tempo', make('output'), 'tempo', 'Tempo'), ...DIALS.map((f) => this.dial(ENDS[f][0], make('span', '', ENDS[f][1]), f, ENDS[f][2])));
    for (const v of VOICES) this.rows.set(v, this.player(v));
    $('parts-new').prepend(icon('dice'));
    $('parts-new').onclick = () => desk.change(roll(desk.version, PLAYERS.filter((p) => plays(desk.version, desk.home, p) && !desk.past.pins.has(p))));
    $('hands').onclick = () => { const { version } = desk; desk.change({ ...version, lineup: { ...version.lineup, hands: !version.lineup.hands } }); };
    $('reset').onclick = () => desk.change({ ...asWritten(desk.version.number), card: desk.version.card }, '', 'Everything put back');
    // On a phone the sound may only start as the finger is lifted.
    hold($<HTMLButtonElement>('written'), () => { begin(true); desk.try(asWritten(desk.version.number), true); }, () => { desk.try(null, true); begin(true); });
    desk.watch(() => this.show());
  }
  private dial(low: string, high: HTMLElement, c: Control, name: string): HTMLElement { const ends = make('span', 'ends', make('span', '', low), high); if (c !== 'tempo') ends.ariaHidden = 'true'; return make('label', 'dial', ends, this.slide(c, name)); }
  private slide(c: Control, name: string): HTMLElement {
    const slider = make('input'), [low, high] = rangeOf(c);
    slider.type = 'range'; slider.min = String(low); slider.max = String(high); slider.step = isFeel(c) ? '5' : '1'; slider.ariaLabel = name;
    slider.oninput = () => this.desk.set({ [c]: slider.valueAsNumber }, c); this.sliders.set(c, slider);
    return make('span', 'slide', slider, make('i'));
  }
  private player(v: Voice): HTMLElement[] {
    const { desk } = this, name = button(NAMES[v], () => desk.set({ [v]: stands(desk.version, v, 0) ? 0 : desk.past.back(v) })), row = make('div', 'voice', name, this.slide(v, `Volume of ${whose(v)}`));
    name.ariaLabel = `Turn off ${whose(v)}`; this.names.set(v, name);
    if (v === 'yours') return [row];
    const dice = button('', () => desk.change(roll(desk.version, [v]))), pin = button('', () => { const { pins } = desk.past; if (!pins.delete(v)) pins.add(v); desk.show(); });
    dice.append(icon('dice')); pin.append(icon('pin')); dice.className = pin.className = 'small';
    dice.ariaLabel = `New part for ${whose(v)}`; dice.title = `Write ${whose(v)} a new part`; pin.ariaLabel = `Keep the part of ${whose(v)}`; pin.title = 'Keep this part when the others change';
    this.dice.set(v, dice); this.pins.set(v, pin); row.append(dice, pin);
    if (!(v in SOUNDS)) return [row];
    const p = v as Changer, pick = make('select');
    pick.ariaLabel = `Instrument of ${whose(v)}`; pick.append(...SOUNDS[p].map((s) => new Option(SOUND_NAMES[s], s))); pick.onchange = () => desk.change(give(desk.version, desk.home, p, pick.value)); this.picks.set(p, pick);
    return [row, make('div', 'voice how', pick, make('span', 'ends', ENDS[BUSY[p] as 'bassBusy'][0]), this.slide(BUSY[p], ENDS[BUSY[p] as 'bassBusy'][2]), make('span', 'ends', 'Busy'))];
  }
  /** The controls for the players in one part of the paper. The visitor's notes share the tune's. */
  of(player: Player): HTMLElement[] { return [...this.rows.get(player)!, ...(player === 'tune' ? this.rows.get('yours')! : [])]; }

  /** Puts every control where the visitor's version has it. */
  show(): void {
    const { version, home, past } = this.desk, own = asWritten(version.number), d = diff(own, version, home), same = !d.controls.length && !d.rolls.length && !d.sounds.length && !d.hands;
    for (const [c, slider] of this.sliders) {
      const at = stands(version, c, home.own), range = rangeOf(c), rest = c === 'tempo' || isFeel(c) ? usual(c, home.own) : 0;
      slider.value = String(at); slider.style.setProperty('--from', rest <= range[0] ? '0%' : spot(Math.min(rest, at), range)); slider.style.setProperty('--to', spot(Math.max(rest, at), range));
      slider.ariaValueText = c === 'tempo' ? `${at} beats a minute` : isFeel(c) ? (at ? `${ENDS[c][at < 0 ? 0 : 1].toLowerCase()}, ${Math.abs(at)}%` : 'as written') : at ? `${Math.round((at / MIXED) * 100)}%` : 'off';
    }
    $('dials').querySelector('output')!.textContent = `${stands(version, 'tempo', home.own)} BPM`;
    for (const [v, name] of this.names) name.ariaPressed = String(!stands(version, v, home.own));
    for (const [p, pin] of this.pins) { pin.ariaPressed = String(past.pins.has(p)); const n = version.lineup.rolls[p] ?? 0; this.dice.get(p)!.dataset['rolled'] = n ? String(n) : ''; }
    for (const p of CHANGERS) this.picks.get(p)!.value = soundOf(version, home, p);
    $('hands').hidden = home.flavour.hands; $('hands').ariaPressed = String(version.lineup.hands);
    $<HTMLButtonElement>('reset').disabled = same; $<HTMLButtonElement>('written').disabled = same && !version.card;
  }
  /** Marks where everything would stand in another version, before it is made real. */
  land(next: Version | null): void {
    const { version, home } = this.desk, d = next && diff(version, next, home), moves = (c: Control) => !!d?.controls.includes(c);
    for (const c of CONTROLS) { const slider = this.sliders.get(c)!, ring = slider.nextElementSibling as HTMLElement; ring.classList.toggle('on', moves(c)); ring.style.left = spot(stands(moves(c) ? next! : version, c, home.own), rangeOf(c)); }
    for (const [p, dice] of this.dice) dice.classList.toggle('next', !!d?.rolls.includes(p));
    for (const [p, pick] of this.picks) pick.classList.toggle('next', !!d?.sounds.includes(p));
    $('hands').classList.toggle('next', !!d?.hands);
  }
}
