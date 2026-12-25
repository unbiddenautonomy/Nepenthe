import { HOURS, RULESET, type Market } from '@nepenthe/market-core';
import { makeDay } from '../../market-core/src/day.ts';
import { connect, type Desk } from '../src/contract/connect.ts';
import type { FromMarket, ToMarket } from '../src/contract/messages.ts';
import type { OrderRequest } from '../src/contract/broker.ts';
import { SimDesk } from '../src/market/desk.ts';

export const DATE = '2026-12-24', SOME = ['RELIANCE', 'HDFCBANK', 'ITC', 'TITAN'];
/** A day of a few companies, which runs in a tenth of the time. */
export const small = (seed: string, companies = SOME): Market => makeDay({ ruleset: RULESET, seed, date: DATE, wire: 'normal' }, { companies, checkpoints: false });
export const deskOf = (seed: string, start?: number, companies?: string[]): SimDesk => new SimDesk({ seed, date: DATE, wire: 'normal' }, start, small(seed, companies));

/** A desk that has traded for a few minutes, with orders placed on it straight. */
export function trading(seed: string, start?: number): SimDesk { const desk = deskOf(seed, start); desk.run(HOURS.opens + 300); return desk; }
export const order = (more: Partial<OrderRequest> = {}): OrderRequest => ({ instrument: 'RELIANCE', side: 'buy', product: 'intraday', type: 'market', qty: 100, validity: 'day', ...more });

/** Opens a window on a desk through a line that copies every message, as a port does. `sent` keeps them all. */
export async function windowOn(desk: SimDesk): Promise<Desk & { sent: (FromMarket | ToMarket)[] }> {
  const sent: (FromMarket | ToMarket)[] = [];
  let toDesk: (m: ToMarket) => void = () => {}, toWindow: (m: FromMarket) => void = () => {};
  const carry = <T extends FromMarket | ToMarket>(m: T): T => { const copy = structuredClone(m); sent.push(copy); return copy; };
  desk.serve({ post: (m) => { toWindow(carry(m)); }, listen: (on) => { toDesk = on; } });
  return { ...await connect({ post: (m) => { toDesk(carry(m)); }, listen: (on) => { toWindow = on; } }), sent };
}
