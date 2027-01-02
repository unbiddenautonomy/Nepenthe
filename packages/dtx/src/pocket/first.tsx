/** What the hints and the tour say on a phone, where all of it is a press or a slide. */
import type { JSX } from 'solid-js';
import { Greeting, HintNotes, Tour, type Says, type Stop } from '../shell/first.tsx';
import { whole } from '../shell/stage.tsx';
import { useShell } from '../shell/state.ts';
import { Name } from '../ui/figures.tsx';
import { usePocket } from './state.ts';

const TRADE = '.dock .trade', TICKET = '.rising.ticket', SQUAWK = '.foot .squawk', LENSES = '.lenses', CHART = 'pocket-chart', dock = (tab: string) => `.dock [data-tab=${tab}]`;

/** The first minute on a phone: the card at the door, the hints and the tour. */
export function FirstMinute(): JSX.Element {
  const at = useShell(), pocket = usePocket(), close = () => pocket.setSheet(undefined), slides = () => at.look().send === 'slide';
  const says: Says = {
    keys: { at: [TRADE], ways: ['above'], says: () => <>Trade writes an order for <Name of={pocket.name()} />. Nothing is sent until you {slides() ? 'slide' : 'send'} it.</> },
    send: { at: [TICKET], ways: ['above', 'left'], says: () => <>The stop is already set. If it is reached, you lose about {whole(at.arranged().rules.risk)}. {slides() ? 'Slide across' : 'Press the button'} to send.</> },
    manage: { at: [dock('Positions')], ways: ['above'], says: () => 'Your trade is live. Positions is where you move its stop, or get out.' },
    slow: { at: [SQUAWK], ways: ['above'], says: () => 'Time slowed by itself, because of a headline on a name you watch. Press this line for the whole day.' },
    truth: { at: [dock('Play')], ways: ['above'], says: () => 'Who took your trades, and were the prices good? End the day under Play, and the X-ray tells you.' },
    lens: { at: [LENSES], ways: ['below'], says: () => 'A swipe across the lower pane turns the lens, and the same chart answers another question. Chart, pressed again below, turns to the depth and the ladder.' },
  };
  const stops: readonly (() => Stop)[] = [
    () => { const was = at.paused(); return { name: 'The day', at: ['.pausing'], ways: ['below'], says: 'The market slows by itself when something matters. Press the clock to hold it still. A pull down on this bar shows the whole day.', done: () => at.paused() !== was || pocket.sheet() === 'day', show: () => at.pause(), after: () => { close(); if (at.paused() && !was) at.pause(); } }; },
    () => { pocket.to('Chart', 'Chart'); const was = at.lensOf(CHART); return { name: 'The chart', at: [LENSES], ways: ['below'], says: 'One chart answers many questions. Press another lens, or swipe across the chart’s edge, and the same bars say something else.', done: () => at.lensOf(CHART) !== was, show: () => at.hold(CHART, { lens: was === 'Trend' ? 'Price' : 'Trend' }) }; },
    () => { const sent = at.account().orders.length, name = pocket.name(); return { name: 'The ticket', at: [TICKET, TRADE], ways: ['above', 'left'], says: <>Press Trade to write an order for <Name of={name} />, and {slides() ? 'slide' : 'press'} to send it. It fills in the book, against one of the simulated traders.</>, done: () => at.account().orders.length > sent, show: () => at.write({ instrument: name, side: 'buy', type: 'market', risk: at.arranged().rules.risk }), after: close }; },
    () => ({ name: 'The wire', at: [SQUAWK], ways: ['above'], says: 'Headlines, your fills and the turns of the session are called out on this line. Press it to read back what the day has brought.', done: () => pocket.sheet() === 'day', show: () => pocket.setSheet('day'), after: close }),
    () => ({ name: 'The scorecard', at: ['.to-score', '.positions .worth', dock('Positions')], ways: ['above', 'below'], says: 'Thirteen numbers say how you trade, and each tells how many cases it stands on. It is under Positions, behind today’s result.', done: () => pocket.sheet() === 'score', show: () => pocket.setSheet('score'), after: close }),
    () => ({ name: 'The X-ray', at: ['.way-in', dock('Play')], ways: ['below', 'above'], says: 'When your day or a scene ends, the X-ray shows what was hidden: what each share was worth, and who took your trades. It opens under Play.', done: () => pocket.tab() === 'Play', show: () => pocket.to('Play') }),
  ];
  return (
    <>
      <Greeting leads="scene" go={(name) => { at.open('GP', { name }); }} />
      <HintNotes says={says} ticket={() => pocket.sheet() === 'ticket'} />
      <Tour stops={stops} end="About this desk, under Play, brings this tour back whenever you want it." go={() => pocket.to('Chart', 'Chart')} />
    </>
  );
}
