/**
 * "Ask the band": a line to type in. The model reads the words and says which faders they mean, the faders move, and
 * one line says what was understood, with a way to take each change back. Nothing typed here leaves the device.
 */
import { playerIn } from '../ask/keywords.ts';
import { ACTIONS, ASKED_VOICES, type Answer, type AskedVoice, type Move } from '../ask/moves.ts';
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

/** A change that is to wait, last or come bit by bit. The faders only move now. */
const TIMED = /\b(bars?|beats?|minutes?|seconds?|gradually|slowly (over|get|bring|fade)|until|every|one by one|at the (start|end)|(in|during|before|after|when) the (intro|break|build|drop|end))\b/i, QUESTION = /^(who|what|why|how|when|where|which|is|are|do|does|did)\b/i;
/** What the page does for a request that is more than a fader. */
export interface Acts { go(section: 'break' | 'drop'): void; next(): void; /** Whether a player has anything to play on this track. */ plays(voice: Voice): boolean }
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
    const began = performance.now(), answer = reader.read(words), took = performance.now() - began;
    reader.point(words, answer); this.explain(answer, took);
    // In the order they were asked for.
    const place = (m: Move) => words.toLowerCase().indexOf(m.word ?? '');
    if (answer.moves.length) { this.done([...answer.moves].sort((a, b) => place(a) - place(b)), answer.outside); $<HTMLInputElement>('words').select(); }
    else {
      const [text, guesses] = this.decline(words, answer);
      this.say(guesses.length ? `${text} Did you mean ${guesses.length > 1 ? 'one of these' : 'this'}?` : text, guesses.map((g) => this.button(this.name(g), () => this.done([g], false))));
    }
  }
  /** An honest no: what was heard, and what cannot be done about it. */
  private decline(words: string, { outside, guesses }: Answer): [string, readonly Move[]] {
    const heard = QUESTION.test(words) ? null : playerIn(words);
    if (heard && !this.voices(heard).length) return [this.absent(heard), []];
    if (outside && TIMED.test(words)) return ['I can’t time a change yet. I can only make it from now on.', guesses];
    if (heard === 'yours' && outside) return ['I heard your notes. You can change them on the grid, and I can only change how loud they are.', guesses];
    if (heard) {
      const many = ['hats', 'hands', 'chords', 'beat'].includes(heard), who = heard === 'yours' ? 'your notes' : heard === 'hands' ? 'the hand drums' : `the ${this.who(heard).toLowerCase()}`;
      if (outside) return [`I heard ${who}. I can’t change ${many ? 'their' : 'its'} notes or ${many ? 'their' : 'its'} sound yet, only how loud ${many ? 'they are' : 'it is'}.`, guesses];
      return [`I heard ${who}, but not what to do.`, guesses.length ? guesses : (['up', 'down', 'off'] as const).map((way) => ({ target: heard, way, size: 'plain', sure: 0 }))];
    }
    return outside ? [`I can’t do that one. ${SUMMARY}`, []] : guesses.length ? ['I am not sure about that.', guesses] : [`I don’t know that one yet. ${SUMMARY}`, []];
  }
  /** Not every track has hand drums, and the visitor may have no notes in yet. */
  private absent(v: AskedVoice): string { return v === 'yours' ? 'You have no notes of your own in yet.' : `This track has no ${v === 'hands' ? 'hand drums' : this.who(v).toLowerCase()}.`; }
  /** Makes the moves, and shows each with a way to take it back. */
  private done(moves: readonly Move[], rest: boolean): void {
    if (moves.some((m) => m.target === 'undo')) {
      if (!this.last.length) { this.say('There is nothing to take back yet.'); return; }
      this.mixer.set(Object.assign({}, ...this.last.map((d) => d.before).reverse())); this.last = []; this.say(`${ACTED.undo}.`); return;
    }
    const isVoice = (m: Move) => (ASKED_VOICES as readonly string[]).includes(m.target), missing = moves.filter((m) => isVoice(m) && !this.voices(m.target as AskedVoice).length).map((m) => this.absent(m.target as AskedVoice));
    moves = moves.filter((m) => !isVoice(m) || this.voices(m.target as AskedVoice).length);
    const alone = moves.filter((m) => m.way === 'only').map((m) => m.target as AskedVoice), only = alone.flatMap((v) => this.voices(v)), done: Done[] = [];
    if (only.length) done.push(this.set(`Only ${alone.map((v) => this.who(v).toLowerCase()).join(' and ')}`, Object.fromEntries(VOICES.map((v) => [v, only.includes(v) ? this.mixer.stands(v) || this.mixer.back(v) : 0]))));
    for (const m of moves) if (!(ACTIONS as readonly string[]).includes(m.target) && m.way !== 'only') done.push(this.set(this.name(m), this.places(m)));
    for (const m of moves) {
      if (m.target === 'reset') done.push(this.set(ACTED.reset, {}, () => this.mixer.rest()));
      else if (m.target === 'new') { this.acts.next(); done.push({ text: ACTED.new, before: {} }); }
      else if (m.target === 'break' || m.target === 'drop') { this.acts.go(m.target); done.push({ text: ACTED[m.target], before: {} }); }
    }
    this.last = done;
    this.say([...missing, ...(rest && done.length ? ['I did the part I can.'] : [])].join(' '), done.map((d) => {
      if (!Object.keys(d.before).length) { const s = document.createElement('span'); s.className = 'did'; s.textContent = d.text; return s; }
      const b = this.button(d.text, () => { this.mixer.set(d.before); b.disabled = true; this.last = this.last.filter((x) => x !== d); }), undo = document.createElement('span');
      undo.textContent = 'Undo'; b.append(undo); b.ariaLabel = `Undo ${d.text}`;
      return b;
    }));
  }
  private voices(v: AskedVoice): readonly Voice[] { return (v === 'beat' ? DRUMS : [v]).filter((w) => this.acts.plays(w)); }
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
