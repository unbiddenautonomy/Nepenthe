/** What the hints and the tour say on a laptop, where most of it is a key. */
import { createMemo, untrack, type JSX } from 'solid-js';
import { panesOf } from '../desk/layout.ts';
import { chartAt } from '../panes/chart-use.ts';
import { turnLens } from '../panes/chart.tsx';
import { Name } from '../ui/figures.tsx';
import { Greeting, HintNotes, Tour, type Says, type Stop } from './first.tsx';
import { KeyFor } from './keys.tsx';
import { whole } from './stage.tsx';
import { useShell, type Shell } from './state.ts';

const Enter = (): JSX.Element => <kbd>Enter</kbd>, TRADE = 1, PLAY = 8, PLAY_KEY = `.rail button:nth-child(${PLAY})`, SEND = '.body[data-kind=TICKET] .send', LENS = '.frame[data-kind=GP] [data-menu=lens]', WIRE = '.callout .says';

const says = (at: Shell): Says => ({
  keys: { at: ['.frame[data-kind=WL]'], says: () => <><KeyFor of="buy" /> buys <Name of={at.nameIn(at.here())} /> and <KeyFor of="sell" /> sells it. Nothing is sent until you press <Enter />.</> },
  send: { at: [SEND], ways: ['left', 'above', 'below'], says: () => <>The stop is already set. If it is reached, you lose about {whole(at.arranged().rules.risk)}. <Enter /> sends the order.</> },
  manage: { at: ['.frame[data-kind=POS]', '.frame[data-kind=GP]'], ways: ['above', 'left', 'right', 'below'], says: () => <>Your trade is live. Drag its stop on the chart to move it, or press <KeyFor of="sell" /> to sell.</> },
  slow: { at: ['.callout'], ways: ['above', 'below'], says: () => <>Time slowed by itself, because of a headline on a name you watch. <KeyFor of="skip" /> goes on to the next event.</> },
  truth: { at: [PLAY_KEY], says: () => <>Who took your trades, and were the prices good? End the day under Play, and the X-ray tells you.</> },
  lens: { at: [LENS], ways: ['below', 'above'], says: () => <><KeyFor of="lens" /> asks the same chart another question, such as its trend or its volume.</> },
  find: { at: ['.command'], ways: ['below'], says: () => <><KeyFor of="command" /> finds any name or function. It takes whole orders too, such as B ITC 100.</> },
});

const stops = (at: Shell): readonly (() => Stop)[] => {
  const chart = () => panesOf(at.root()).find((p) => p.kind === 'GP')?.id, score = () => panesOf(at.root()).find((p) => p.kind === 'SCORE')?.id, toTrade = () => { if (!chart()) at.go(TRADE); };
  const wire = () => document.querySelector<HTMLElement>(WIRE), history = () => !!document.querySelector('.panel.history');
  return [
    () => ({ name: 'The day', at: ['.ribbon .whole'], ways: ['above'], says: 'The whole day runs along here, and slows by itself when something matters. Press a moment behind the playhead to look back at it.', done: () => at.past() !== undefined, show: () => at.lookBack(at.clock().time - 1200), after: () => at.lookBack(undefined) }),
    () => { toTrade(); const was = at.lensOf(chart()!); return { name: 'The chart', at: [LENS], ways: ['below', 'left'], says: <>One chart answers many questions. Press <KeyFor of="lens" /> to turn it to its next lens.</>, done: () => { const now = chart(); return now !== undefined && at.lensOf(now) !== was; }, show: () => { const now = chart(); if (now && chartAt(now)) turnLens(at, now, 1); } }; },
    () => { toTrade(); const sent = at.account().orders.length, name = at.nameIn(at.here()); return { name: 'The ticket', at: [SEND, '.frame[data-kind=WL]'], ways: ['left', 'right', 'above'], says: <>Press <KeyFor of="buy" /> to write an order for <Name of={name} />, and <Enter /> to send it. It fills in the book, against one of the simulated traders.</>, done: () => at.account().orders.length > sent, show: () => at.write({ instrument: name, side: 'buy', type: 'market', risk: at.arranged().rules.risk }) }; },
    () => ({ name: 'The wire', at: [WIRE], ways: ['above'], says: 'Headlines, your fills and the turns of the session are called out on this line. Press it to read back what the day has brought.', done: history, show: () => wire()?.click(), after: () => { if (history()) wire()?.click(); } }),
    () => { const had = score(); return { name: 'The scorecard', at: ['.body[data-kind=SCORE]', '.command'], ways: ['below', 'left', 'above'], says: <>Thirteen numbers say how you trade, and each tells how many cases it stands on. Press <KeyFor of="command" />, type score, and press <Enter />.</>, done: () => score() !== undefined, show: () => { at.open('SCORE'); }, after: () => { const now = score(); if (now && !had) at.shut(now); } }; },
    () => ({ name: 'The X-ray', at: ['.way-in', PLAY_KEY], ways: ['right', 'above', 'left'], says: <>When your day or a scene ends, the X-ray shows what was hidden: what each share was worth, and who took your trades. Press <kbd>{PLAY}</kbd> to see where it opens.</>, done: () => at.space() === PLAY, show: () => at.go(PLAY) }),
  ];
};

/** The first minute on a laptop: the card at the door, the hints and the tour. */
export function FirstMinute(): JSX.Element {
  // The ticket keeps the keyboard once it has sent, so it is at work only from when an order is written on it until that one is sent.
  const at = useShell(), before = createMemo(() => { at.draft(); return untrack(() => at.account().orders.length); }), toTrade = () => { if (!panesOf(at.root()).some((p) => p.kind === 'GP')) at.go(TRADE); };
  return (
    <>
      <Greeting go={(name) => { toTrade(); at.open('GP', { name }); }} />
      <HintNotes says={says(at)} ticket={() => at.here()?.kind === 'TICKET' && at.account().orders.length === before()} />
      <Tour stops={stops(at)} end={<>DTX, at the top left, brings this tour and the rest of the card back whenever you want it.</>} go={() => { if (at.space() === PLAY) at.go(TRADE); }} />
    </>
  );
}
