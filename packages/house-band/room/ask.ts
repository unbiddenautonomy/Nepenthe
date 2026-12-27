/**
 * "Ask the band": a line to type in. The model reads the words and says which faders they mean, the faders move, and
 * one line says what was understood, with a way to take each change back. Nothing typed here leaves the device.
 */
import { ACTIONS, type Answer, type AskedVoice, type Move } from '../ask/moves.ts';
import facts from '../ask/model/facts.json' with { type: 'json' };
import type { Reader } from '../ask/read.ts';
import { VOICES, type Voice } from '../core/style.ts';
import { MIXED, NAMES, rangeOf, type Control, type Mixer } from './mixer.ts';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
/** How far one request moves a fader: a little, plainly, or a lot. */
const STEPS = { tempo: { little: 4, plain: 10, lots: 22 }, feel: { little: 25, plain: 50, lots: 100 }, up: { little: 8, plain: 16, lots: 30 }, down: { little: 12, plain: 25, lots: 42 } };
const QUIETEST = 12, DRUMS = ['kick', 'clap', 'hats', 'hands'] as const;
/** What the visitor reads when a feel moves down or up. */
const FELT = { tempo: ['Slower', 'Faster'], bright: ['Darker', 'Brighter'], space: ['Drier', 'Deeper'], drums: ['Calmer drums', 'Busier drums'], mood: ['Sadder', 'Warmer'] } as const;
const ACTED = { break: 'To the break', drop: 'To the drop', new: 'New track', undo: 'Taken back', reset: 'Everything put back' } as const;
const SUMMARY = 'I can change the tempo, how dark, deep, busy or sad it is, and how loud each player is. I can also go to the break or the drop, or find another track.';

/** What the page does for a request that is more than a fader. */
export interface Acts { go(section: 'break' | 'drop'): void; next(): void }
interface Done { text: string; before: Partial<Record<Control, number>> }

export class Asking {
  private readonly mixer: Mixer; private readonly acts: Acts; private readonly load: () => Promise<Reader>;
  private reader: Promise<Reader> | null = null; private last: Done[] = [];

  constructor(mixer: Mixer, acts: Acts, load: () => Promise<Reader>) {
    this.mixer = mixer; this.acts = acts; this.load = load;
    const line = $<HTMLInputElement>('words');
    $('facts').textContent = `A small model trained for this band reads your words. It is ${(facts.size / 1e6).toFixed(1)} MB, it runs on your device, and nothing you type leaves it. It began as the smallest BERT, a language model Google gives away, and then learnt this one job from about a million requests put together by a program. It can only move what you can move here by hand. On ${facts.requests} test requests it had never seen it got ${facts.right} right, where a plain list of keywords got ${facts.list}. It still gets some wrong, such as ${facts.misses.map((m) => `“${m}”`).join(', ')}.`;
    // The model is fetched when someone first shows an interest, and never before.
    line.onfocus = () => void this.ready().catch(() => {});
    $<HTMLFormElement>('asking').onsubmit = (e) => { e.preventDefault(); if (line.value.trim()) void this.ask(line.value.trim()); };
  }
  private ready(): Promise<Reader> { return (this.reader ??= this.load().catch((e: unknown) => { this.reader = null; throw e; })); }

  private async ask(words: string): Promise<void> {
    let reader: Reader;
    try { reader = await this.ready(); } catch { this.say('The band could not learn to read just now. Try again in a moment, or move the faders by hand.'); return; }
    const began = performance.now(), answer = reader.read(words);
    this.explain(answer, performance.now() - began);
    // In the order they were asked for.
    const place = (m: Move) => words.toLowerCase().indexOf(m.word ?? '');
    if (answer.moves.length) { this.done([...answer.moves].sort((a, b) => place(a) - place(b)), answer.outside); $<HTMLInputElement>('words').select(); }
    else if (answer.guesses.length) this.say('I am not sure about that. Did you mean one of these?', answer.guesses.map((g) => this.button(this.name(g), () => this.done([g], false))));
    else this.say(`I can’t do that one. ${SUMMARY}`);
  }
  /** Makes the moves, and shows each with a way to take it back. */
  private done(moves: readonly Move[], rest: boolean): void {
    if (moves.some((m) => m.target === 'undo')) {
      if (!this.last.length) { this.say('There is nothing to take back yet.'); return; }
      this.mixer.set(Object.assign({}, ...this.last.map((d) => d.before).reverse())); this.last = []; this.say(`${ACTED.undo}.`); return;
    }
    const alone = moves.filter((m) => m.way === 'only').map((m) => m.target as AskedVoice), only = alone.flatMap((v) => this.voices(v)), done: Done[] = [];
    if (only.length) done.push(this.set(`Only ${alone.map((v) => this.who(v).toLowerCase()).join(' and ')}`, Object.fromEntries(VOICES.map((v) => [v, only.includes(v) ? this.mixer.stands(v) || this.mixer.back(v) : 0]))));
    for (const m of moves) if (!(ACTIONS as readonly string[]).includes(m.target) && m.way !== 'only') done.push(this.set(this.name(m), this.places(m)));
    for (const m of moves) {
      if (m.target === 'reset') done.push(this.set(ACTED.reset, {}, () => this.mixer.rest()));
      else if (m.target === 'new') { this.acts.next(); done.push({ text: ACTED.new, before: {} }); }
      else if (m.target === 'break' || m.target === 'drop') { this.acts.go(m.target); done.push({ text: ACTED[m.target], before: {} }); }
    }
    this.last = done;
    this.say(rest ? 'I did the part I can.' : '', done.map((d) => {
      if (!Object.keys(d.before).length) { const s = document.createElement('span'); s.className = 'did'; s.textContent = d.text; return s; }
      const b = this.button(d.text, () => { this.mixer.set(d.before); b.disabled = true; this.last = this.last.filter((x) => x !== d); }), undo = document.createElement('span');
      undo.textContent = 'Undo'; b.append(undo); b.ariaLabel = `Undo ${d.text}`;
      return b;
    }));
  }
  private voices(v: AskedVoice): readonly Voice[] { return v === 'beat' ? DRUMS : [v]; }
  private who(v: AskedVoice): string { return v === 'beat' ? 'Drums' : v === 'yours' ? 'Your notes' : NAMES[v]; }
  private name(m: Move): string {
    if (m.target in ACTED) return ACTED[m.target as keyof typeof ACTED];
    if (m.way === 'to') return `${this.places(m).tempo} BPM`;
    if (m.target in FELT) return FELT[m.target as keyof typeof FELT][m.way === 'down' ? 0 : 1];
    const who = this.who(m.target as AskedVoice);
    return m.way === 'only' ? `Only ${who.toLowerCase()}` : `${who} ${{ up: 'up', down: 'down', off: 'off', on: 'back' }[m.way as 'up']}`;
  }
  /** Where the faders go for a move. */
  private places(m: Move): Partial<Record<Control, number>> {
    const inside = (c: Control, v: number) => { const [low, high] = rangeOf(c); return Math.max(low, Math.min(high, v)); }, { mixer } = this;
    if (m.way === 'to') return { tempo: inside('tempo', m.to!) };
    if (m.target in FELT) { const c = m.target as keyof typeof FELT, step = STEPS[c === 'tempo' ? 'tempo' : 'feel'][m.size]; return { [c]: inside(c, mixer.stands(c) + (m.way === 'up' ? step : -step)) }; }
    return Object.fromEntries(this.voices(m.target as AskedVoice).map((v) => {
      const now = mixer.stands(v);
      return [v, m.way === 'off' ? 0 : m.way === 'on' ? now || mixer.back(v) : m.way === 'up' ? inside(v, (now || MIXED - 10) + STEPS.up[m.size]) : now && Math.max(QUIETEST, now - STEPS.down[m.size])];
    }));
  }
  private set(text: string, to: Partial<Record<Control, number>>, act = () => this.mixer.set(to)): Done {
    const all = (Object.keys(to).length ? Object.keys(to) : [...(['tempo', 'bright', 'space', 'drums', 'mood'] as const), ...VOICES]) as Control[], before = new Map(all.map((c) => [c, this.mixer.stands(c)]));
    act();
    const moved = all.filter((c) => this.mixer.stands(c) !== before.get(c));
    // The tempo is a number people know, so it is said.
    const shown = moved.includes('tempo') && moved.length === 1 ? `${text === `${this.mixer.tempo} BPM` ? 'Tempo' : text}, ${before.get('tempo')} to ${this.mixer.tempo} BPM` : moved.length ? text : `${text}: it already is, as far as it goes`;
    return { text: shown, before: Object.fromEntries(moved.map((c) => [c, before.get(c)!])) };
  }
  private button(text: string, press: () => void): HTMLButtonElement { const b = document.createElement('button'); b.type = 'button'; b.textContent = text; b.onclick = press; return b; }
  private say(text: string, rest: readonly HTMLElement[] = []): void { const p = document.createElement('span'); p.textContent = text; $('heard').replaceChildren(...(text ? [p] : []), ...rest); $('heard').scrollIntoView({ block: 'nearest' }); }
  /** For whoever wants to look behind it: what the model made of the words, and how sure it was. */
  private explain({ seen }: Answer, took: number): void {
    $('seen').replaceChildren(...seen.filter((m, i) => !i || m.sure > 0.03).map((m) => {
      const row = document.createElement('li'), what = document.createElement('span'), bar = document.createElement('meter'), sure = document.createElement('span');
      what.textContent = `${this.name(m)}${m.word ? `, from “${m.word}”` : ''}`; bar.value = m.sure; bar.ariaLabel = 'How sure'; sure.textContent = `${Math.round(m.sure * 100)}%`;
      row.append(what, bar, sure);
      return row;
    }));
    $('took').textContent = `Read in ${took < 10 ? took.toFixed(1) : Math.round(took)} thousandths of a second, on this device.`;
  }
}
