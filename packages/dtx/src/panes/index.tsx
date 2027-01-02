import type { Component } from 'solid-js';
import { AlertsPane, SoundButton } from './alerts.tsx';
import type { PaneUse, Shell } from '../shell/state.ts';
import { AccountCount, ContractNote, ExitAllButton, Funds, Orders, Positions, Trades } from './blotter.tsx';
import { Chart, ChartAbout, chartKeys, ChartTools } from './chart.tsx';
import { CompanyPane } from './company.tsx';
import { BreadthPane, IndicesPane } from './crowd.tsx';
import { Cues } from './cues.tsx';
import { FeedStatus, Help, Keys, Layouts, Soon } from './desk.tsx';
import { Ladder, LadderTools } from './ladder.tsx';
import { FlowsPane, HeatPane, HeatTools, MoversPane, SectorsPane } from './market.tsx';
import { LevelChoice, Quote } from './quote.tsx';
import { NameAbout } from './parts.tsx';
import { Score, Xray } from './after.tsx';
import { Scenes } from './scenes.tsx';
import { Screener } from './screener.tsx';
import { Tape } from './tape.tsx';
import { Ticket } from './ticket.tsx';
import { ListChoice, Watchlist } from './watchlist.tsx';

type Part = Component<{ at: PaneUse }>;
export interface PaneKind {
  title: string; short?: string; class?: string; body: Part;
  /** What the header says it is on, and the tools it puts there. */
  about?: Part; tools?: Part;
  /** The pane a tablet gives the most room to. */
  main?: boolean;
  /** One that needs as much room, and stands above it there. */
  wide?: boolean;
  /** A number beside its tab. */
  count?: (at: Shell) => number;
  /** Keys of its own, while it has the keyboard. */
  keys?: (use: PaneUse, at: Shell, e: KeyboardEvent) => void;
}

/** Every pane that can be opened, by the code that opens it. */
export const PANES: Record<string, PaneKind> = {
  WL: { title: 'Watchlist', short: 'Watch', class: 'watch', body: Watchlist, tools: ListChoice },
  Q: { title: 'Quote', class: 'quote', body: Quote, about: NameAbout, tools: LevelChoice },
  GP: { title: 'Chart', class: 'chart', body: Chart, about: ChartAbout, tools: ChartTools, main: true, keys: chartKeys },
  TAPE: { title: 'Tape', class: 'tape', body: Tape, about: NameAbout },
  TICKET: { title: 'Order ticket', short: 'Ticket', class: 'ticket', body: Ticket, about: NameAbout },
  LAD: { title: 'Ladder', class: 'ladder', body: Ladder, about: NameAbout, tools: LadderTools },
  HEAT: { title: 'Heat map', wide: true, short: 'Map', body: HeatPane, tools: HeatTools }, SECT: { title: 'Sectors', wide: true, body: SectorsPane }, SCAN: { title: 'Screener', wide: true, short: 'Scans', body: Screener }, MOV: { title: 'Movers', body: MoversPane }, FLOW: { title: 'Flows', body: FlowsPane }, DES: { title: 'Company', body: CompanyPane, about: NameAbout },
  BRD: { title: 'Breadth', body: BreadthPane }, IDX: { title: 'Indices', body: IndicesPane },
  GLOB: { title: 'Global cues', short: 'Cues', body: Cues },
  POS: { title: 'Positions', class: 'blotter', body: Positions, tools: ExitAllButton, count: AccountCount.positions },
  ORD: { title: 'Orders', class: 'blotter', body: Orders, count: AccountCount.orders },
  TRD: { title: 'Trades', class: 'blotter', body: Trades, count: AccountCount.trades },
  ALERT: { title: 'Alerts', class: 'blotter', body: AlertsPane, tools: SoundButton, count: (at) => at.arranged().alerts.filter((a) => !a.rests).length },
  FUNDS: { title: 'Funds', class: 'blotter', body: Funds }, CHG: { title: 'Contract note', short: 'Note', class: 'blotter', body: ContractNote },
  LAY: { title: 'Layouts', body: Layouts }, KEYS: { title: 'Keys', body: Keys }, HELP: { title: 'Help', body: Help }, FEED: { title: 'Feed', body: FeedStatus }, SCENE: { title: 'Scenes', body: Scenes, main: true }, XRAY: { title: 'X-ray', class: 'after', body: Xray, main: true }, SCORE: { title: 'Scorecard', short: 'Score', class: 'after', body: Score, main: true }, SOON: { title: 'Soon', class: 'soon', body: Soon, main: true },
};
