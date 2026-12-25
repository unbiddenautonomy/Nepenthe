import { CHARGES } from '@nepenthe/market-core';
import type { Charges, Product, Side } from '../contract/broker.ts';
import type { Paise } from '../contract/feed.ts';

/** What an order has traded, all of its fills together. */
export interface Traded { product: Product; side: Side; value: Paise }

/** The rulebook gives its rates in rupees on a crore of trade. */
const CRORE = 10_000_000;

/** What a day's orders cost. Brokerage has a limit for each order, so each comes as one. */
export function chargesOn(orders: readonly Traded[]): Charges {
  let brokerage = 0, tax = 0, exchange = 0, regulator = 0, stamp = 0;
  for (const { product, side, value } of orders) {
    const rates = CHARGES.products[product], share = (rate: number) => value * rate / CRORE;
    brokerage += Math.min(rates.brokerage.most * 100, share(rates.brokerage.perCrore));
    tax += share(rates.tax[side]);
    exchange += share(rates.exchange);
    regulator += share(rates.regulator);
    if (side === 'buy') stamp += share(rates.stampOnBuy);
  }
  const gst = (brokerage + exchange + regulator) * CHARGES.gstPercent / 100;
  const lines = { brokerage: Math.round(brokerage), tax: Math.round(tax), exchange: Math.round(exchange), regulator: Math.round(regulator), stamp: Math.round(stamp), gst: Math.round(gst) };
  return { ...lines, total: Object.values(lines).reduce((a, b) => a + b, 0) };
}
