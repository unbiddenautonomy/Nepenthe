/** One condition, put together from plain lists: a reading, which side of it, and a number or another reading. The screener and the alerts share it, on a laptop and on a phone. */
import { createMemo, For, Show, type JSX } from 'solid-js';
import type { Instrument } from '../contract/feed.ts';
import { against, canCross, CHOOSABLE, EVERY, FACT_KEYS, factOf, headOf, IS, isStudy, kindOf, restudied, rivals, turned, type Condition, type Every, type Is, type Kind, type Reading, type StudyReading, type Write } from '../desk/screen.ts';
import { FAMILIES, Running } from '../study/study.ts';
import { studyOf } from '../study/studies.ts';
import { count, rupees } from '../ui/figures.tsx';
import { Icon } from '../ui/icons.tsx';
import { Typed } from '../ui/typed.tsx';

export const WORDS: Write = { rupees, count };
const BARS: Record<Every, string> = { '1m': '1 minute', '5m': '5 minutes', '15m': '15 minutes', '1h': '1 hour', '1d': '1 day' };
/** What stands before and after a number of each kind. */
const UNITS: Record<Kind, readonly [string, string]> = { level: ['₹', ''], money: ['₹', ''], percent: ['', '%'], plain: ['', ''], times: ['', '×'], shares: ['', ''], crore: ['₹', 'cr'], count: ['', ''], days: ['', 'days'] };
const keyOf = (r: Reading): string => (isStudy(r) ? `${r.study}.${r.line}` : r.fact), NUMBER = '#';
const from = (key: string, every: Every): Reading => { const fact = FACT_KEYS.find((f) => f === key); if (fact) return { fact }; const [study, line] = key.split('.') as [string, string]; return { study, line: Number(line), every }; };
/** A number as it is typed, with the sign that a keyboard has or the longer one that the desk writes. */
const number = (typed: string): number | undefined => { const n = Number(typed.replace('−', '-')); return typed.trim() && Number.isFinite(n) ? n : undefined; };

/** The browser's own list, which every phone knows how to open. */
export function Pick(p: { label: string; at: string; pick: (to: string) => void; class?: string; children: JSX.Element }): JSX.Element {
  return <span class={`picker ${p.class ?? ''}`}><select aria-label={p.label} value={p.at} onChange={(e) => p.pick(e.currentTarget.value)}>{p.children}</select><Icon of="down" /></span>;
}
const Lines = (p: { at: string }): JSX.Element => <For each={FAMILIES}>{(family) => <optgroup label={family}><For each={CHOOSABLE.filter((c) => c.study.family === family)}>{(c) => <option value={`${c.study.key}.${c.line}`} selected={p.at === `${c.study.key}.${c.line}`}>{c.name}</option>}</For></optgroup>}</For>;

/** How long a study looks back, and the like. */
function Inputs(p: { of: StudyReading; put: (to: StudyReading, run: boolean) => void }): JSX.Element {
  const study = () => studyOf(p.of.study)!, inputs = createMemo(() => new Running(study(), p.of.with).inputs);
  const put = (n: number, to: number, run: boolean) => { const all = new Running(study(), inputs().map((v, i) => (i === n ? to : v))).inputs, { with: _, ...rest } = p.of; p.put(all.every((v, i) => v === study().inputs[i]!.at) ? rest : { ...rest, with: all }, run); };
  return <For each={study().inputs}>{(i, n) => <span class="asked-number brief"><Typed aria-label={`${study().name}, ${i.name.toLowerCase()}`} title={i.name} text={String(inputs()[n()])} done={(t) => { const v = number(t); if (v !== undefined) put(n(), v, false); }} step={(w) => put(n(), Number((inputs()[n()]! + w * (i.step ?? 1)).toFixed(4)), true)} /></span>}</For>;
}

export function Ask(p: { of: Condition; /** `run` joins the steps of one key that is held. */ put: (to: Condition, run?: boolean) => void; drop?: (() => void) | undefined; /** The name it is asked of, when it is only one. */ about?: Instrument | undefined }): JSX.Element {
  const left = () => p.of.left, right = () => p.of.right, unit = () => UNITS[kindOf(left())], others = createMemo(() => rivals(left())), study = (side: 'left' | 'right') => { const r = p.of[side]; return isStudy(r) ? r : undefined; };
  const sides = (): readonly Is[] => (canCross(p.of) ? IS : IS.slice(0, 2)), step = () => { const k = kindOf(left()); return k === 'percent' || k === 'times' ? 0.1 : k === 'crore' ? 50 : k === 'level' && p.about ? p.about.tick / 100 : 1; };
  const turnRight = (key: string) => { const c = p.of; if (key === NUMBER) p.put(against(c, typeof c.right === 'number' ? c.right : 0)); else { const to = from(key, study('left')?.every ?? '1d'), same = keyOf(c.left) === key; p.put(against(c, same && isStudy(to) ? { ...to, with: new Running(studyOf(to.study)!, study('left')?.with).inputs.map((v, i) => (i ? v : v * 2)) } : to)); } };
  return (
    <div class="asks">
      <Pick label="What to read" at={keyOf(left())} pick={(k) => p.put(turned(p.of, from(k, study('left')?.every ?? study('right')?.every ?? '1d')))} class="asked">
        <optgroup label="Price, trade and news"><For each={FACT_KEYS}>{(f) => <option value={f} selected={keyOf(left()) === f}>{factOf(f).name}</option>}</For></optgroup><Lines at={keyOf(left())} />
      </Pick>
      <Show when={study('left')}>{(r) => <><Inputs of={r()} put={(to, run) => p.put(restudied(p.of, 'left', to), run)} /><Pick label="On bars of" at={r().every} pick={(e) => p.put(restudied(p.of, 'left', { ...r(), every: e as Every }))}><For each={EVERY}>{(e) => <option value={e} selected={r().every === e}>{BARS[e]}</option>}</For></Pick></>}</Show>
      <Pick label="Which side" at={p.of.is} pick={(i) => p.put({ ...p.of, is: i as Is })} class="which-way"><For each={sides()}>{(i) => <option value={i} selected={p.of.is === i}>{i}</option>}</For></Pick>
      <Show when={others().length}><Pick label="Of what" at={typeof right() === 'number' ? NUMBER : keyOf(right() as Reading)} pick={turnRight} class="asked">
        <option value={NUMBER} selected={typeof right() === 'number'}>a number</option><For each={others()}>{(r) => { const k = keyOf(r); return <option value={k} selected={typeof right() !== 'number' && keyOf(right() as Reading) === k}>{isStudy(r) ? CHOOSABLE.find((c) => c.study.key === r.study && c.line === r.line)!.name : 'its price'}</option>; }}</For>
      </Pick></Show>
      <Show when={typeof right() === 'number'} fallback={<Show when={study('right')}>{(r) => <><Inputs of={r()} put={(to, run) => p.put(restudied(p.of, 'right', to), run)} /><Show when={!study('left')}><Pick label="On bars of" at={r().every} pick={(e) => p.put(restudied(p.of, 'right', { ...r(), every: e as Every }))}><For each={EVERY}>{(e) => <option value={e} selected={r().every === e}>{BARS[e]}</option>}</For></Pick></Show></>}</Show>}>
        <span class="asked-number">{unit()[0]}<Typed aria-label={`${headOf(left())}, ${p.of.is}`} text={String(right()).replace('-', '−')} done={(t) => { const n = number(t); if (n !== undefined) p.put({ ...p.of, right: n }); }} step={(w) => p.put({ ...p.of, right: Number(((right() as number) + w * step()).toFixed(4)) }, true)} />{unit()[1]}</span>
      </Show>
      <Show when={p.drop}>{(drop) => <button type="button" class="tool" aria-label="Take this condition away" title="Take it away" onClick={() => drop()()}><Icon of="close" /></button>}</Show>
    </div>
  );
}
