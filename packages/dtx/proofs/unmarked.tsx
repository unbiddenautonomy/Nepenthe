/** The same desk on a feed that says its prices are not simulated and that its clock cannot be turned. Only shell-test.ts opens it: it shows that one word from a feed takes every mark away. */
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
import { Desk } from '../src/shell/desk.tsx';

const { feed, broker, controls } = await openSimulated({ seed: 'desk test', date: '2026-12-24', wire: 'normal' });
controls!.step(1800);
render(() => <Desk market={{ feed: { ...feed, about: { ...feed.about, id: 'other', simulated: false, can: { ...feed.about.can, clockControl: false } } }, broker }} />, document.getElementById('desk')!);
