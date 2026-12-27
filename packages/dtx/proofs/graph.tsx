/** The desk with its clock stopped at ten, and its charts laid open to graph-test.ts, which asks them where things stand. */
import '../look/fonts.css';
import '../look/tokens.css';
import '../look/desk.css';
import '../look/ui.css';
import '../look/shell.css';
import '../look/panes.css';
import '../look/chart.css';
import '../look/pocket.css';
import { render } from 'solid-js/web';
import { openSimulated } from '../src/open.ts';
import { chartAt } from '../src/panes/chart-use.ts';
import { Desk } from '../src/shell/desk.tsx';

const market = await openSimulated({ seed: 'desk test', date: '2026-12-24', wire: 'normal' }), { controls, broker, feed } = market;
controls!.speed(0);
const ten = feed.clock().time + 3600;
await new Promise<void>((done) => { const stop = feed.onClock((c) => { if (c.time >= ten) { stop(); done(); } }); controls!.step(3600); });
Object.assign(globalThis, { proof: { chartAt, broker, feed, controls } });
render(() => <Desk market={{ ...market, controls: { ...controls!, speed: () => {}, direct: () => {} } }} shelf={{ read: () => localStorage.getItem('graph'), write: (text) => { localStorage.setItem('graph', text); } }} />, document.getElementById('desk')!);
