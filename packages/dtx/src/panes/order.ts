/** The order being written. The laptop's ticket and the phone's are two faces of this, and so are its lines on a chart. */
import { batch, createEffect, createMemo, createSignal, on, onCleanup, untrack, type Accessor } from 'solid-js';
import type { Exits, MarginQuote, OrderRequest, OrderType, Product, Side } from '../contract/broker.ts';
import type { Paise } from '../contract/feed.ts';
import { cautions, costOf, measured, placeOf, RANGE_BARS, RANGES, sizeFor, snap, walk, wayOf, type Apart, type Caution, type Measure } from '../desk/plan.ts';
import { useShell } from '../shell/state.ts';
import { Running } from '../study/study.ts';
import { studyOf } from '../study/studies.ts';
import { count, rupees } from '../ui/figures.tsx';
import { named } from '../ui/mark.ts';
import { createDepth } from './book.ts';

export const TYPES = { Market: 'market', Limit: 'limit', SL: 'stop limit', 'SL-M': 'stop' } as const satisfies Record<string, OrderType>, PRODUCTS = { Intraday: 'intraday', Delivery: 'delivery' } as const satisfies Record<string, Product>, LASTS = { Day: 'day', Now: 'now' } as const satisfies Record<string, OrderRequest['validity']>;
export const MEASURES = { '₹': 'price', 'Points': 'points', '%': 'percent' } as const satisfies Record<string, Measure>;
export const keyOf = <T extends string>(of: Record<T, string>, v: string): T => (Object.keys(of) as T[]).find((k) => of[k] === v)!;
export type Leg = 'stop' | 'target';
/** Days of bars that are asked for, to have enough five-minute ones on the first morning after a holiday. */
const BACK = 7 * 86_400;
/** The same order twice within this many milliseconds is one press that bounced. */
const TWICE = 400;

/** `written` runs each time an order from elsewhere has been put on the ticket. */
export function createOrder(name: Accessor<string>, shown: Accessor<boolean>, written?: () => void) {
  const at = useShell(), { qty, product } = at, quote = createMemo(() => at.quoteOf(name())), i = () => at.instrument(name()), book = createDepth(name, shown), rules = () => at.arranged().rules;
  const [side, setSide] = createSignal<Side>('buy'), [type, setType] = createSignal<OrderType>('market'), [price, setPrice] = createSignal(0), [trigger, setTrigger] = createSignal(0), [validity, setValidity] = createSignal<OrderRequest['validity']>('day'), [shows, setShows] = createSignal(0);
  const [stop, setStop] = createSignal<Apart>(), [target, setTarget] = createSignal<Apart>(), [follows, setFollows] = createSignal(false), [by, setBy] = createSignal<Measure>('price'), LEGS = { stop: [stop, setStop], target: [target, setTarget] } as const;
  const [needs, setNeeds] = createSignal<MarginQuote>(), [answer, setAnswer] = createSignal<{ good: boolean; says: string }>(), [gone, setGone] = createSignal(false);
  const last = () => quote()()?.last ?? i().previousClose, priced = () => type() === 'limit' || type() === 'stop limit', waits = () => type() === 'stop' || type() === 'stop limit';
  /** The price it is judged by, where the trade would begin. */
  const judged = () => (priced() ? price() : type() === 'stop' ? trigger() : last());
  /** A change by hand. What was said of the last order is over, and this one is a new one. */
  const anew = (change: () => void) => batch(() => { setAnswer(undefined); setGone(false); change(); }), touch = (change: () => void) => { at.touch(untrack(name)); anew(change); };
  /** Prices to begin from: a limit where the order would rest, and a stop half a percent beyond the last price. */
  const suggest = () => { const way = wayOf(side()), q = quote()(), { tick } = i(), far = snap(last() * (1 + way * 0.005), tick); setTrigger(far); setPrice(type() === 'stop limit' ? far + way * 2 * tick : (side() === 'buy' ? q?.bid : q?.ask) || last()); };

  const position = () => at.account().positions.find((x) => x.instrument === name() && x.product === product()), held = () => position()?.qty ?? 0;
  /** It opens something, or adds to it. One that only closes has nothing left to protect. */
  const opens = () => (held() + wayOf(side()) * qty()) * wayOf(side()) > 0, kept = () => (held() * wayOf(side()) > 0 ? position()?.exits : undefined);
  const legAt = (leg: Leg): Paise | undefined => { const a = LEGS[leg][0](); return a && opens() ? placeOf(a, leg, side(), judged(), i().tick) : undefined; };
  const setLeg = (leg: Leg, px: Paise | undefined) => { LEGS[leg][1](px === undefined ? undefined : measured(by(), px, judged())); if (leg === 'stop' && px === undefined) setFollows(false); };
  const exits = createMemo((): Exits | undefined => { const s = legAt('stop'), t = legAt('target'); return s || t ? { ...(s ? { stop: s } : {}), ...(t ? { target: t } : {}), ...(s && follows() ? { trail: Math.max(i().tick, snap(Math.abs(judged() - s), i().tick)) } : {}) } : undefined; }, undefined, { equals: (a, b) => a?.stop === b?.stop && a?.target === b?.target && a?.trail === b?.trail });

  /** The other way round, with the stop and the target as far away as they were. */
  const turn = (to: Side) => touch(() => { if (to === side()) return; const were = [legAt('stop'), legAt('target')].map((p) => p && Math.abs(p - judged())); setSide(to); suggest(); (['stop', 'target'] as const).forEach((leg, n) => { const far = were[n]; if (far) setLeg(leg, judged() + wayOf(to) * (leg === 'stop' ? -far : far)); }); });
  createEffect(on(name, () => anew(() => { setStop(undefined); setTarget(undefined); setFollows(false); setShows(0); suggest(); })));
  createEffect(on(at.draft, (d) => {
    if (!d) return;
    if (d.keep) { turn(d.side); return; }
    // The same name goes on with the stop and the target that were set, unless the trade turns round.
    const turned = d.side !== side();
    touch(() => {
      setSide(d.side); setType(d.type); if (d.qty) at.setQty(d.qty); if (d.product) at.setProduct(d.product); setValidity(d.validity ?? 'day'); setShows(0); suggest(); if (d.price) setPrice(d.price); if (d.trigger) setTrigger(d.trigger);
      if (turned || d.exits) { setLeg('stop', d.exits?.stop); setLeg('target', d.exits?.target); }
    });
    if (d.risk) void byRisk(d.risk);
    written?.();
  }));

  const order = createMemo((): OrderRequest => { const e = exits(); return { instrument: name(), side: side(), product: product(), type: type(), qty: qty(), validity: validity(), ...(priced() ? { price: price() } : {}), ...(waits() ? { trigger: trigger() } : {}), ...(shows() && shows() < qty() ? { shows: shows() } : {}), ...(e ? { exits: e } : {}) }; });
  // What it needs is asked again when the order changes, when the account does, and as the price moves.
  let asked = 0;
  createEffect(() => { const o = order(); at.account(); quote()()?.last; if (!shown()) return; const mine = ++asked; void at.broker.margin([o]).then((m) => { if (mine === asked) setNeeds(m); }); });

  /** What the prices in view would do with it now. An order that rests costs nothing to fill, and one that waits is judged as if its moment had come. */
  const reach = createMemo(() => { const b = book(), against = side() === 'buy' ? b.asks : b.bids; if (!b.bids.length && !b.asks.length) return undefined; const w = walk(qty(), against, side(), type() === 'limit' ? price() : undefined), best = [b.bids[0]?.px, b.asks[0]?.px].filter((p) => p !== undefined); return { ...w, cost: best.length === 2 ? costOf(w, side(), (best[0]! + best[1]!) / 2) : 0 }; });
  const risk = (): Paise | undefined => { const s = legAt('stop') ?? (opens() ? kept()?.stop : undefined); return s === undefined ? undefined : Math.max(0, (judged() - s) * wayOf(side())) * qty(); };
  const thoughts = createMemo((): Caution[] => cautions({ order: order(), last: last(), held: held(), kept: kept(), risk: risk(), rules: rules(), refusal: needs()?.refusal, walk: reach(), cost: reach()?.cost, paused: at.paused() }, { count, rupees }));

  // Its prices stand on every chart of the name while the ticket is open, and may be moved from there. One that has been sent stands there as itself.
  createEffect(() => {
    const o = order(), there = shown() && !gone() && (o.type !== 'market' || o.exits);
    if (!there) return;
    at.setWriting({ order: o, move: (to) => touch(() => { if (to.price) setPrice(to.price); if (to.trigger) setTrigger(to.trigger); if (to.stop) setLeg('stop', to.stop); if (to.target) setLeg('target', to.target); }) });
    onCleanup(() => at.setWriting(undefined));
  });

  /** Puts the stop as far away as the name usually goes. */
  async function byRange(): Promise<void> {
    const id = name(), daily = product() === 'delivery', bars = await at.feed.candles(id, daily ? '1d' : '5m', daily ? 0 : at.clock().time - BACK, Infinity), run = new Running(studyOf('ATR')!, [RANGE_BARS]);
    run.set(bars);
    const range = run.lines[0]?.findLast((n) => n === n);
    if (id !== name()) return;
    if (!range) { setAnswer({ good: false, says: 'There are not enough bars yet to know its range.' }); return; }
    const apart = Math.max(i().tick, snap(range * RANGES, i().tick));
    touch(() => { setLeg('stop', judged() - wayOf(side()) * apart); });
    setAnswer({ good: true, says: `The stop is ₹${rupees(apart / 100)} away, which is ${RANGES} times its average range over ${daily ? 'a day' : 'five minutes'}.` });
  }
  /** As many shares as lose the rupees to risk, and no more than there is money for. */
  async function byRisk(most = rules().risk): Promise<void> {
    if (!opens()) { setAnswer({ good: false, says: 'This closes what you hold, so there is nothing to risk.' }); return; }
    if (legAt('stop') === undefined) await byRange();
    const s = legAt('stop'), { lot } = i();
    if (s === undefined) return;
    const apart = Math.abs(judged() - s), n = sizeFor(most, apart, lot);
    if (!n) { setAnswer({ good: false, says: `Even ${count(lot)} would lose ₹${rupees(apart * lot / 100)} at that stop.` }); return; }
    const m = await at.broker.margin([{ ...untrack(order), qty: n }]), short = m.refusal?.rule === 'margin' && m.needs > 0, to = short ? Math.floor(n * m.free / m.needs / lot) * lot : n;
    if (to < lot) { setAnswer({ good: false, says: m.refusal!.says }); return; }
    touch(() => { at.setQty(to); });
    setAnswer({ good: true, says: short ? `Your money reaches ${count(to)}. Your rule would allow ${count(n)}.` : `${count(to)} would lose ₹${rupees(apart * to / 100)} at the stop.` });
  }

  const words = () => `${side() === 'buy' ? 'Buy' : 'Sell'} ${count(qty())} ${type() === 'market' ? 'at market' : type() === 'stop' ? `past ${rupees(trigger() / 100)}` : `at ${rupees(price() / 100)}`}`;
  let sentAt = -Infinity, before = '';
  /** Sends it, and says whether the broker took it. */
  async function send(): Promise<boolean> {
    const now = performance.now(), o = untrack(order), text = `${words()}, ${named(o.instrument)}`;
    if (text === before && now - sentAt < TWICE) return false;
    sentAt = now; before = text;
    const ack = await at.broker.place(o);
    batch(() => { setAnswer(ack.ok ? { good: true, says: `Sent: ${text}` } : { good: false, says: ack.refusal.says }); if (ack.ok) { setGone(true); at.touch(undefined); } });
    if (ack.ok) at.say(`Sent: ${text}`);
    return ack.ok;
  }
  return {
    i, quote: () => quote()(), last, side, product, type, qty, price, trigger, validity, shows, priced, waits, needs, words, send, judged, held, opens, kept, exits, legAt, risk, reach, rules, thoughts, answer, by, follows, byRange, byRisk: () => byRisk(),
    setQty: (n: number) => touch(() => at.setQty(n)), setPrice: (n: Paise) => touch(() => setPrice(n)), setTrigger: (n: Paise) => touch(() => setTrigger(n)), setProduct: (to: Product) => touch(() => at.setProduct(to)), setValidity: (to: OrderRequest['validity']) => touch(() => setValidity(to)), setShows: (n: number) => touch(() => setShows(n)),
    turn,
    setType: (to: OrderType) => touch(() => { setType(to); suggest(); }),
    /** A stop or a target at a price, as it was measured, or none. */
    leg: (leg: Leg): Apart | undefined => (opens() ? LEGS[leg][0]() : undefined), setLeg: (leg: Leg, px: Paise | undefined) => touch(() => setLeg(leg, px)), setApart: (leg: Leg, n: number) => touch(() => { LEGS[leg][1]({ by: by(), n }); }),
    measure: (to: Measure) => batch(() => { const places = [legAt('stop'), legAt('target')]; setBy(to); (['stop', 'target'] as const).forEach((leg, n) => { if (places[n] !== undefined) setLeg(leg, places[n]); }); }),
    follow: async (yes: boolean) => { if (yes && legAt('stop') === undefined) await byRange(); touch(() => setFollows(yes && legAt('stop') !== undefined)); },
  };
}
export type OrderInHand = ReturnType<typeof createOrder>;
/** What a hand types, as paise or as a whole number, or nothing when it is neither. */
export const money = (text: string): number | undefined => { const n = Number(text); return Number.isFinite(n) && n > 0 && text.trim() ? Math.round(n * 100) : undefined; }, whole = (text: string): number | undefined => (/^\d+$/.test(text.trim()) && Number(text) > 0 ? Number(text) : undefined);
