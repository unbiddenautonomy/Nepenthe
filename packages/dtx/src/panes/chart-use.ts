/** What the parts of one chart share: its body, its tools in the header, its sheets on a phone and the command line. */
import { createRoot, createSignal, type Accessor, type Setter } from 'solid-js';
import type { Board } from '../chart/board.ts';
import type { ChartView, OnChart } from '../chart/view.ts';
import type { Tool } from '../desk/charts.ts';
import type { Running, Study } from '../study/study.ts';
import { brief, rupees } from '../ui/figures.tsx';

export type Menu = 'interval' | 'type' | 'compare' | 'lens' | 'studies' | 'signs';
export interface ChartUse {
  tool: Accessor<Tool | undefined>; setTool: Setter<Tool | undefined>;
  menu: Accessor<Menu | undefined>; setMenu: Setter<Menu | undefined>;
  /** Whether it has room for its drawing tools without being asked, and for a line of vital signs. */
  wide: Accessor<boolean>; setWide: Setter<boolean>; roomy: Accessor<boolean>; setRoomy: Setter<boolean>;
  /** What is on it, once it has been drawn. */
  on: Accessor<readonly OnChart[]>; setOn: Setter<readonly OnChart[]>;
  /** Counts up a few times a second while its last bar moves, for words that need not follow every trade. */
  beat: Accessor<number>; setBeat: Setter<number>;
  view?: ChartView; board?: Board;
}
const charts = new Map<string, ChartUse>();
/** It belongs to the pane and not to whoever asks first. */
export function chartAt(id: string): ChartUse {
  let c = charts.get(id);
  if (!c) {
    c = createRoot(() => {
      const [tool, setTool] = createSignal<Tool>(), [menu, setMenu] = createSignal<Menu>(), [wide, setWide] = createSignal(true), [roomy, setRoomy] = createSignal(true), [on, setOn] = createSignal<readonly OnChart[]>([]), [beat, setBeat] = createSignal(0);
      return { tool, setTool, menu, setMenu, wide, setWide, roomy, setRoomy, on, setOn, beat, setBeat };
    });
    charts.set(id, c);
  }
  return c;
}

/** RSI 14, and MACD while its lengths are the usual ones. */
export const titleOf = ({ study, inputs }: Pick<Running, 'study' | 'inputs'>): string => (study.inputs[0]?.name === 'Length' || study.inputs.some((i, n) => i.at !== inputs[n]) ? [study.short, ...(study.inputs.length > 1 && study.inputs.every((i, n) => !n || i.at === inputs[n]) ? inputs.slice(0, 1) : inputs)].join(' ') : study.short);
/** How a study's numbers are written. */
export const numbers = (s: Study): (n: number) => string => { const plain = (n: number) => n.toFixed(s.places ?? 2).replace('-', '−'); return s.as === 'price' ? rupees : s.as === 'shares' ? brief : s.as === 'percent' ? (n) => `${plain(n)}%` : s.as === 'times' ? (n) => `${plain(n)}×` : plain; };
