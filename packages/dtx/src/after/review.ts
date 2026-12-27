/** A session once it has ended: three questions, the visitor's guesses, and then the truth. It is kept with its market, so a desk that comes back to it finds it as it was left. */
import { createSignal, type Accessor } from 'solid-js';
import type { Time } from '../contract/feed.ts';
import type { Play } from '../contract/play.ts';
import type { Guess } from '../desk/calls.ts';
import type { Question, Traced, Xray } from '../contract/xray.ts';

/** `end` is the card with the result, `ask` the questions, and `told` the X-ray. */
export type Step = 'end' | 'ask' | 'told';

export function createReview(play: Play) {
  const [step, setStep] = createSignal<Step>('end'), [questions, setQuestions] = createSignal<readonly Question[]>(), [guesses, setGuesses] = createSignal<readonly Guess[]>([]), [xray, setXray] = createSignal<Xray>(), [failed, setFailed] = createSignal<string>();
  /** The name and the moment the X-ray is turned to. */
  const [on, setOn] = createSignal<{ name?: string; time?: Time }>({}), [page, setPage] = createSignal<'X-ray' | 'Scorecard'>('X-ray');
  const traces = new Map<string, Accessor<Traced | undefined>>(), wrong = (why: unknown) => { setFailed(why instanceof Error ? why.message : String(why)); };
  const change = (i: number, to: Partial<Guess>) => setGuesses((all) => all.map((g, n) => (n === i ? { ...g, ...to } : g)));
  return {
    step, questions, guesses, xray, failed, on, page, setPage,
    /** Whether this session's guesses are already on the visitor's record. */
    counted: false,
    /** Goes to the questions, or straight to the X-ray when they have been answered. */
    open(): void {
      if (step() === 'told') return;
      setStep('ask');
      if (!questions()) void play.questions().then((all) => { setGuesses(all.map(() => ({ sure: false }))); setQuestions(all); }, wrong);
    },
    /** Pressing an option again takes it back. */
    pick: (i: number, at: number) => { if (guesses()[i]?.at === at) setGuesses((all) => all.map((g, n) => (n === i ? { sure: false } : g))); else change(i, { at }); },
    sure: (i: number, sure: boolean) => { change(i, { sure }); },
    /** The guesses are in, so the truth may be told. */
    tell(): void { if (step() !== 'ask') return; setStep('told'); void play.xray().then((x) => { if (!on().name) setOn({ name: x.names[0]! }); setXray(x); }, wrong); },
    turn: (name: string, time?: Time) => { setOn(time === undefined ? { name } : { name, time }); },
    look: (time: Time | undefined) => { setOn(({ name }) => ({ ...(name ? { name } : {}), ...(time === undefined ? {} : { time }) })); },
    trace(id: string): Accessor<Traced | undefined> {
      let t = traces.get(id);
      if (!t) { const [at, set] = createSignal<Traced>(); t = at; traces.set(id, t); void play.traced(id).then(set, wrong); }
      return t;
    },
  };
}
export type Review = ReturnType<typeof createReview>;
