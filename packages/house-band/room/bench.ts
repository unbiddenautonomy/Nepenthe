/**
 * "Ask the band": a line to type in, and the model at work on it. While someone types, each word that moves something is
 * underlined and rings show where the faders would land. Enter makes it real. An answer can be taken back, corrected, or
 * turned into a word of the visitor's own. Nothing typed here leaves the device.
 */
import { ACTED, describe, diff, isSame, listed, low, nameOf, who, type Change } from '../ask/change.ts';
import type { Outcome, Step } from '../ask/history.ts';
import { playerIn, readKeywords } from '../ask/keywords.ts';
import facts from '../ask/model/facts.json' with { type: 'json' };
import { placesOf, type Answer, type AskedVoice, type Move } from '../ask/moves.ts';
import type { Reader } from '../ask/read.ts';
import { apply, isEmpty, keep, learn, meaning, nameIn, readList, readTaught, wordToTeach, type Found, type Taught } from '../ask/taught.ts';
import { trackOf } from '../core/track.ts';
import type { Version } from '../core/version.ts';
import { house } from '../styles/house.ts';
import type { Controls } from './controls.ts';
import type { Desk } from './desk.ts';
import { examples, surprise } from './ideas.ts';
import { $, button, hold, kept, make } from './page.ts';

/** What the page does for a request that is more than a fader. */
export interface Acts { go(section: 'break' | 'drop'): void; next(): void; /** Starts the sound, if nothing has been played yet. `paused` starts it from a pause as well. */ begin(paused?: boolean): void }
interface Reading { words: string; answer: Answer; found: Found[]; outcome: Outcome; took: number }
/** One request and how it went, for the score. */
interface Asked { words: string; did: string; meant: string }
interface Score { right: number; wrong: number; misses: Asked[] }

/** A change that is to wait, last or come bit by bit. The band only changes now. */
const TIMED = /\b(bars?|beats?|minutes?|seconds?|gradually|slowly (over|get|bring|fade)|until|every|one by one|at the (start|end)|(in|during|before|after|when) the (intro|break|build|drop|end))\b/i, QUESTION = /^(who|what|why|how|when|where|which|is|are|do|does|did)\b/i;
const SUMMARY = 'I can change the tempo, how dark, deep, busy or sad it is, who plays, how loud, on what, and with which part.', MISSES = 50, SEEN = 4;
const HELLO = 'Type anything you like. Each word the band understands is underlined, and rings show where the faders would land. Enter makes it real. With Live on, the band follows while you type.';
const quoted = (t: string) => `“${t}”`;

export class Bench {
  private readonly desk: Desk; private readonly controls: Controls; private readonly acts: Acts; private readonly load: () => Promise<Reader>;
  private loading: Promise<Reader> | null = null; private reader: Reader | null = null;
  private readonly line = $<HTMLInputElement>('words'); private readonly live = $<HTMLInputElement>('follow');
  private words: Taught[] = readList(kept.get('words')); private score: Score = { right: 0, wrong: 0, misses: [] };
  /** The last request, until the next one. It counts as right for as long as nobody corrects it. */
  private last: (Asked & { counted: boolean; /** The step it was made from. */ before: Step }) | null = null;
  /** The word being taught, and the version it starts from. */
  private lesson: { from: Version; setting: boolean; /** Whether it corrects the last answer. */ fixes: boolean } | null = null;
  private surprises = 0;

  constructor(desk: Desk, controls: Controls, acts: Acts, load: () => Promise<Reader>) {
    this.desk = desk; this.controls = controls; this.acts = acts; this.load = load;
    try { const s = JSON.parse(kept.get('score') ?? '') as Score; if (s.right >= 0 && s.wrong >= 0 && Array.isArray(s.misses)) this.score = s; } catch { /* Nobody has asked for anything yet. */ }
    const { line } = this;
    $('facts').textContent = `The model is ${(facts.size / 1e6).toFixed(1)} MB and runs on your device, and nothing you type leaves it. It began as the smallest BERT, a language model Google gives away, and then learnt this one job from about two million requests put together by a program. It can only move what you can move here by hand. It still gets some wrong, such as ${facts.misses.map(quoted).join(', ')}.`;
    // The model is fetched when someone first shows an interest, and never before.
    // Coming back to an answered line keeps the answer, and the next request replaces the words.
    line.onfocus = () => {
      if (this.reader) { if ($('heard').childElementCount) requestAnimationFrame(() => line.select()); }
      else void this.ready().then(() => { if (!$('heard').childElementCount) this.typed(); }).catch(() => {});
    };
    const typing = () => { if (!line.value && !this.lesson) this.say(''); this.typed(); };
    line.oninput = typing; line.onscroll = () => { $('under').scrollLeft = line.scrollLeft; };
    line.onkeydown = (e) => { if (e.key === 'Escape') { line.value = ''; typing(); } };
    this.live.onchange = () => this.typed();
    $<HTMLFormElement>('asking').onsubmit = (e) => { e.preventDefault(); const words = line.value.trim(); if (words) void this.ask(words); };
    $<HTMLFormElement>('teach').onsubmit = (e) => { e.preventDefault(); this.learnt(); };
    $('forget').onclick = () => this.endLesson();
    $('copy').onclick = () => void this.copy();
    desk.watch(() => { this.dots(); this.tries(); if (this.lesson) this.soFar(); else if (this.line.value && document.activeElement !== this.line) this.land(null); });
    this.list(); this.tally(); this.typed(); this.dots();
  }
  private ready(): Promise<Reader> { return (this.loading ??= this.load().then((r) => (this.reader = r)).catch((e: unknown) => { this.loading = null; throw e; })); }

  /** What the band makes of some words, before anything is done. */
  private read(words: string): Reading {
    const began = performance.now(), { answer, found } = readTaught(words, this.words, this.reader!), took = performance.now() - began, { version, home } = this.desk;
    // The visitor's own words come first, and the rest of the request works on what they leave.
    let now = version;
    const first = found.map((f): Change => { const from = now; now = apply(f, from, home); return { text: f.taught.setting ? f.taught.name : `${f.away ? 'Less ' : ''}${f.taught.name}: ${low(listed(describe(from, now, home))) || 'as it already is'}`, from, to: now }; });
    // In the order they were asked for.
    return { words, answer, found, took, outcome: this.desk.past.see([...answer.moves].sort((a, b) => (a.at ?? 0) - (b.at ?? 0)), words, first) };
  }
  /** Reads what stands in the line now, on every keystroke. */
  private typed(): void {
    const words = this.line.value;
    if (!words.trim() || !this.reader) { this.underline(null); this.land(null); if (!words.trim()) { $('plain').textContent = HELLO; this.meters([]); if (!this.lesson) this.tries(); } return; }
    const reading = this.read(words), { outcome } = reading;
    if (!this.lesson) { this.say(''); $('tries').hidden = true; }
    this.underline(reading); this.land(outcome.version); this.explain(reading);
    this.desk.try(this.live.checked ? outcome.version : null);
  }
  private land(next: Version | null): void { this.controls.land(next); if (!next) this.desk.try(null); }

  async ask(words: string): Promise<void> {
    if (!this.reader) { $('plain').textContent = `Fetching the model. It is ${(facts.size / 1e6).toFixed(1)} MB, and it comes once.`; }
    this.acts.begin(); this.endLesson();
    if (/^\s*(please )?surprise me\W*$/i.test(words)) { this.line.value = ''; this.typed(); this.surprise(); return; }
    const name = nameIn(words);
    if (name) { this.remember(keep(name, this.desk.version, this.desk.home)); this.line.value = ''; this.typed(); this.say(`Kept. Type ${quoted(name)} whenever you want this setting back, on any track.`); return; }
    try { await this.ready(); } catch { this.say('The model did not arrive just now. Try again in a moment, or move the faders by hand.'); return; }
    const reading = this.read(words), { answer, outcome, found } = reading;
    this.land(null); this.underline(reading); this.explain(reading);
    if (answer.moves.length || found.length) { this.answer(reading, outcome); if (document.activeElement === this.line) this.line.select(); return; }
    const [text, guesses] = this.decline(words, answer);
    this.note(words, 'nothing', false);
    this.say(guesses.length ? `${text} ${guesses.length > 1 ? 'Hold one to hear it, and keep the one you meant.' : 'Hold it to hear it.'}` : text, [...guesses.map((g) => this.guess(g, words)), this.wrong()]);
  }
  /** One thing it might have meant. It plays for as long as it is held. */
  private guess(move: Move, words: string): HTMLElement {
    const { desk } = this, outcome = desk.past.see([move], ''), name = outcome.changes[0]?.text ?? nameOf(move, desk.version, desk.home), take = button('Keep', () => { this.answer({ words, answer: { moves: [move], guesses: [], outside: false, scene: false, seen: [] }, found: [], outcome, took: 0 }, outcome, false); });
    take.ariaLabel = `Keep ${name}`;
    if (outcome.acts.length || isSame(diff(desk.version, outcome.version, desk.home))) { take.textContent = name; return make('span', 'guess', take); }
    const hear = button(name, () => {}), rings = (v: Version | null) => this.controls.land(v);
    hear.ariaLabel = `Hold to hear: ${name}`; hold(hear, () => { this.acts.begin(true); desk.try(outcome.version, true); rings(outcome.version); }, () => { desk.try(null, true); rings(null); });
    return make('span', 'guess', hear, take);
  }
  /** Does it, and shows each change with a way to take it back. */
  private answer({ words, answer }: Reading, outcome: Outcome, counts = true): void {
    const { desk, acts } = this, { past } = desk;
    if (outcome.acts.includes('undo')) {
      if (this.last?.counted && this.last.before === past.steps[past.at - 1]) this.mistaken();
      const { text } = past.step, can = past.at > 0;
      desk.go(past.at - 1); this.last = null; this.say(can ? `Taken back: ${low(text)}.` : 'There is nothing to take back yet.'); return;
    }
    if (outcome.lost) { this.say('Nothing has been changed yet, so I don’t know what to do that to.'); return; }
    const before = past.step, { changes, keeps, missing } = outcome;
    desk.act(() => past.do(outcome));
    for (const act of outcome.acts) { if (act === 'new') acts.next(); else if (act !== 'undo') acts.go(act); }
    const acted = outcome.acts.map((a) => ACTED[a]), did = [...changes.map((c) => c.text), ...acted, ...keeps.map((p) => `${who(p)} kept`)];
    this.note(words, did.join(', ') || 'nothing', counts && did.length > 0, before);
    const chips = changes.map((c) => {
      const b = button(c.text, () => { desk.act(() => past.undoOne(c)); b.disabled = true; this.mistaken(); }), undo = make('span', '', 'Undo');
      b.append(undo); b.ariaLabel = `Undo ${c.text}`; if (isSame(diff(c.from, c.to, desk.home))) b.disabled = true;
      return b;
    });
    const scene = answer.scene && changes.length > 1 ? [button('Undo all of it', () => { desk.back(before); this.mistaken(); for (const c of chips) c.disabled = true; })] : [];
    this.say([...missing.map((v) => this.absent(v)), ...(answer.outside && did.length ? ['I did the part I can.'] : [])].join(' '), [...chips, ...[...acted, ...keeps.map((p) => `${who(p)} kept`)].map((t) => make('span', 'did', t)), ...scene, ...(did.length ? [this.wrong()] : [])]);
  }
  /** An honest no: what was heard, and what cannot be done about it. */
  private decline(words: string, { outside, guesses }: Answer): [string, readonly Move[]] {
    const heard = QUESTION.test(words) ? null : playerIn(words), { past } = this.desk, can = (v: AskedVoice) => v === 'beat' || past.plays(v);
    if (heard && !can(heard)) return [this.absent(heard), []];
    if (outside && TIMED.test(words)) return ['I can’t time a change yet. I can only make it from now on.', guesses];
    if (heard === 'yours' && outside) return ['I heard your notes. You can change them on the grid, and I can only change how loud they are.', guesses];
    if (heard) {
      const many = ['hats', 'hands', 'chords', 'beat'].includes(heard), name = heard === 'yours' ? 'your notes' : heard === 'hands' ? 'the hand drums' : `the ${who(heard).toLowerCase()}`, them = many ? 'them' : 'it';
      if (outside) return [`I heard ${name}, and I can’t do that with ${them}. I can make ${them} louder or quieter, or write ${them} a new part${['bass', 'chords', 'tune'].includes(heard) ? `, and I can change the instrument or how busy ${many ? 'they are' : 'it is'}` : ''}.`, guesses];
      return [`I heard ${name}, but not what to do.`, guesses.length ? guesses : (['up', 'down', 'off'] as const).map((way) => ({ target: heard, way, size: 'plain', sure: 0 }))];
    }
    return outside ? [`I can’t do that one. ${SUMMARY}`, []] : guesses.length ? ['I am not sure about that.', guesses] : [`I don’t know that one yet. ${SUMMARY}`, []];
  }
  /** Not every track has hand drums, and the visitor may have no notes in yet. */
  private absent(v: AskedVoice): string { return v === 'yours' ? 'You have no notes of your own in yet.' : `This track has no ${v === 'hands' ? 'hand drums' : who(v).toLowerCase()}.`; }

  // Teaching it.
  private wrong(): HTMLElement { const b = button('Not what I meant', () => this.teach()); b.className = 'quiet'; return b; }
  /** Takes the answer back, and waits for the visitor to show what they meant. */
  private teach(name = wordToTeach(this.last?.words ?? this.line.value), from?: Version, setting = false): void {
    if (this.last && !from) { this.desk.back(this.last.before); this.mistaken(true); }
    this.lesson = { from: from ?? this.desk.version, setting, fixes: !from };
    this.say(''); this.underline(null); $('tries').hidden = true; $('teach').hidden = false; $<HTMLInputElement>('word').value = name; this.soFar(); $('word').focus({ preventScroll: true });
  }
  private soFar(): void {
    const { from, setting } = this.lesson!, { version, home } = this.desk, so = setting ? keep('', version, home) : learn('', from, version, home), none = isEmpty(so);
    $('means').textContent = none ? 'Move the faders, or anything else here, until it sounds the way you meant.' : `So far: ${meaning(so, home)}.`; $<HTMLButtonElement>('meant').disabled = none;
  }
  private learnt(): void {
    const name = $<HTMLInputElement>('word').value.trim().toLowerCase(), { lesson, desk } = this;
    if (!lesson || !name) return;
    const taught = lesson.setting ? keep(name, desk.version, desk.home) : learn(name, lesson.from, desk.version, desk.home);
    if (this.last && lesson.fixes) this.last.meant = meaning(taught, desk.home);
    this.remember(taught); this.endLesson(); this.line.value = ''; this.typed(); this.save();
    this.say(`Kept. From now on ${quoted(name)} means ${meaning(taught, desk.home)}. Try “a bit ${name}”, or “not so ${name}”.`);
  }
  private endLesson(): void { if (!this.lesson) return; this.lesson = null; $('teach').hidden = true; this.tries(); }
  private remember(taught: Taught): void { this.words = [...this.words.filter((t) => t.name !== taught.name), taught]; this.list(); }
  /** The visitor's own words, each to be changed or let go. */
  private list(): void {
    kept.set('words', JSON.stringify(this.words)); $('no-words').hidden = this.words.length > 0;
    $('mine').replaceChildren(...this.words.map((t) => {
      const { desk } = this, from = () => desk.version, edit = button('Change', () => { const start = from(); desk.change(apply({ taught: t, size: 'plain', away: false }, start, desk.home), '', t.name); this.teach(t.name, start, t.setting); $('teach').scrollIntoView({ block: 'nearest' }); }), drop = button('Remove', () => { this.words = this.words.filter((w) => w !== t); this.list(); });
      edit.ariaLabel = `Change ${t.name}`; drop.ariaLabel = `Remove ${t.name}`;
      return make('li', '', make('b', '', t.name), make('span', '', meaning(t, desk.home)), edit, drop);
    }));
  }

  // Its score with this visitor.
  private note(words: string, did: string, counted: boolean, before = this.desk.past.step): void { this.last = { words, did, meant: '', counted, before }; if (counted) this.score.right++; this.save(); }
  /** The last answer was taken back or corrected. */
  private mistaken(sure = false): void {
    const { last, score } = this;
    if (!last || (!last.counted && !sure) || score.misses.includes(last)) return;
    if (last.counted) score.right--;
    score.wrong++; last.counted = false; score.misses.push(last); if (score.misses.length > MISSES) score.misses.shift();
    this.save();
  }
  private save(): void { const { right, wrong, misses } = this.score; kept.set('score', JSON.stringify({ right, wrong, misses: misses.map(({ words, did, meant }) => ({ words, did, meant })) })); this.tally(); }
  private tally(): void {
    const { right, wrong, misses } = this.score, all = right + wrong;
    $('build').textContent = `${facts.right} of ${facts.requests}`; $('wordlist').textContent = `${facts.list} of ${facts.requests}`; $('yours').textContent = all ? `${right} of ${all}` : 'Nothing yet';
    $('copy').hidden = !misses.length; $('copy').textContent = misses.length === 1 ? 'Copy the miss' : `Copy the ${misses.length} misses`;
  }
  private async copy(): Promise<void> {
    const text = this.score.misses.map((m) => `${m.words} | the band did: ${m.did}${m.meant ? ` | I meant: ${m.meant}` : ''}`).join('\n'), b = $('copy');
    try { await navigator.clipboard.writeText(text); b.textContent = 'Copied'; } catch { const box = $<HTMLTextAreaElement>('misses'); box.hidden = false; box.value = text; box.select(); }
  }

  // What is shown.
  private say(text: string, rest: readonly HTMLElement[] = []): void { $('heard').replaceChildren(...(text ? [make('p', '', text)] : []), ...rest); if (text || rest.length) { $('tries').hidden = true; $('heard').scrollIntoView({ block: 'nearest' }); } }
  /** Something to start with, while the line is empty. */
  private tries(): void {
    const { desk } = this;
    if (this.line.value || $('heard').childElementCount || this.lesson) return;
    $('tries').hidden = false;
    $('tries').replaceChildren(make('span', '', 'Try'), ...examples(desk.version, desk.home).map((e) => button(e, () => { this.line.value = e; void this.ask(e); })), this.surpriser());
  }
  private surpriser(): HTMLButtonElement {
    return button('Surprise me', () => { this.acts.begin(); this.surprise(); });
  }
  private surprise(): void {
    const { desk } = this, before = desk.past.step, { to, say } = surprise(desk.version, trackOf(desk.version.number, house), desk.home, this.surprises++), from = desk.version;
    this.last = null; desk.change(to);
    const text = listed(describe(from, to, desk.home)), b = button(text, () => { desk.back(before); b.disabled = true; });
    b.append(make('span', '', 'Undo')); b.ariaLabel = `Undo ${text}`; this.say(say, [b, this.surpriser()]);
  }
  /** One dot for each change. Any of them can be gone back to. */
  private dots(): void {
    const { past } = this.desk, told = $('told'), rest = past.step.text;
    told.textContent = past.steps.length > 1 ? rest : 'Each change you make becomes a dot here, and you can go back to any of them.';
    $('dots').replaceChildren(...past.steps.map((s, i) => { const b = button('', () => this.desk.go(i)); b.ariaLabel = `${i ? `Change ${i}: ` : ''}${s.text}`; b.ariaCurrent = String(i === past.at); b.className = i > past.at ? 'undone' : ''; b.onpointerenter = b.onfocus = () => { told.textContent = s.text; }; b.onpointerleave = b.onblur = () => { told.textContent = rest; }; return b; }));
    $('dots').hidden = past.steps.length < 2;
  }
  /** Draws a line under each word that moves something, with what it moves. */
  private underline(reading: Reading | null): void {
    const under = $('under'), { line } = this;
    if (!reading) { under.replaceChildren(); return; }
    const text = line.value, places = placesOf(text), { answer, found } = reading, { version, home } = this.desk, marks = new Map<number, { until: number; says: string[]; sure: boolean }>();
    const mark = (at: number | undefined, says: string, sure: boolean, until = (at ?? 0) + 1) => { if (at === undefined || !places[at] || !places[until - 1]) return; const m = marks.get(at); if (m) m.says.push(says); else marks.set(at, { until, says: [says], sure }); };
    for (const f of found) mark(f.at, `${f.taught.name}, your word`, true, f.until);
    for (const m of answer.moves) mark(m.at, nameOf(m, version, home), true);
    if (!marks.size && answer.guesses[0]) mark(answer.guesses[0].at, `${nameOf(answer.guesses[0], version, home)}?`, false);
    const parts: (Node | string)[] = []; let done = 0;
    for (const [at, { until, says, sure }] of [...marks].sort((a, b) => a[0] - b[0])) {
      const from = places[at]![0], to = places[until - 1]![1];
      if (from < done) continue;
      const label = make('small', '', says.length > 1 ? [says[0], ...says.slice(1).map((s) => s.toLowerCase())].join(', ') : says[0]!);
      parts.push(text.slice(done, from), make('mark', sure ? '' : 'unsure', text.slice(from, to), label)); done = to;
    }
    under.replaceChildren(...parts, text.slice(done)); under.scrollLeft = line.scrollLeft;
    // Labels are often longer than their words, so each one makes room for the one before it.
    let free = 0;
    for (const label of under.querySelectorAll('small')) { const at = (label.parentElement as HTMLElement).offsetLeft, left = Math.max(at, free); label.style.left = `${left - at}px`; free = left + label.offsetWidth + 10; }
  }
  /** For whoever wants to look behind it: what the model made of the words, how sure it was, and what a plain list would have done. */
  private explain({ words, answer, found, outcome, took }: Reading): void {
    this.meters(answer.seen.filter((m) => m.sure > 0.03), found);
    const list = this.desk.past.see(readKeywords(words).moves, words), names = (o: Outcome) => [...o.changes.map((c) => c.text), ...o.acts.map((a) => ACTED[a]), ...o.keeps.map((p) => `${who(p)} kept`)], theirs = names(list), ours = names(outcome), same = [...theirs].sort().join() === [...ours].sort().join();
    $('plain').textContent = `A plain list of keywords would ${same ? 'do the same' : theirs.length ? `do this: ${low(listed(theirs))}` : 'do nothing'}.`;
    $('took').textContent = `Read in ${took < 10 ? took.toFixed(1) : Math.round(took)} ms, on this device`;
  }
  private meters(seen: readonly Move[], found: readonly Found[] = []): void {
    const { version, home } = this.desk;
    $('seen').replaceChildren(...found.map((f) => make('li', '', make('span', '', `${f.taught.name}, from your own words`))), ...Array.from({ length: Math.max(0, SEEN - found.length) }, (_, i) => {
      const m = seen[i], bar = make('meter'), row = make('li', m ? '' : 'none', make('span', '', m ? nameOf(m, version, home) : ''), bar, make('span', '', m ? `${Math.round(m.sure * 100)}%` : ''));
      bar.value = m?.sure ?? 0; bar.ariaLabel = 'How sure'; if (!m) row.ariaHidden = 'true';
      return row;
    }));
    if (!seen.length) $('took').textContent = '';
  }
}
