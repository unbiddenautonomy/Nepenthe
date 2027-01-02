/** What the desk is showing: its layout, its links, its settings and the pane that has the keyboard. The market's own state stays behind the contracts. */
import { batch, createContext, createEffect, createMemo, createSignal, getOwner, on, onCleanup, runWithOwner, untrack, useContext, type Accessor } from 'solid-js';
import type { Account, Exits, Order, Product } from '../contract/broker.ts';
import type { Desk } from '../contract/connect.ts';
import type { Cares, Cause, Clock, Headline, Instrument, Interval, Level, Print, Quote, Time } from '../contract/feed.ts';
import { alike, MOST_ALERTS, type Alert, type Awaits, type Ring } from '../desk/alerts.ts';
import { SEEN, type Seen } from '../desk/first.ts';
import { lensNames, studiesOf, type Drawing, type StudyAt } from '../desk/charts.ts';
import type { Draft } from '../desk/command.ts';
import { functionOf } from '../desk/functions.ts';
import { coming, happened, type Coming, type Happening } from '../desk/happened.ts';
import { movesOf } from '../desk/cues.ts';
import { again, back, fresh, note, type History } from '../desk/history.ts';
import type { Keys } from '../desk/keys.ts';
import { add, change, close, dock, grow, panesOf, show, stacksOf, stackWith, type Group, type Node, type PaneAt } from '../desk/layout.ts';
import { read, renamed, SPEEDS, type Arranged, type Carries, type Look, type Saved, type Speed } from '../desk/saved.ts';
import { createReview, type Review } from '../after/review.ts';
import { callsAfter } from '../desk/calls.ts';
import { wonAfter, type Shelf } from '../desk/scene-desk.ts';
import { ACCOUNT, ACCOUNT_TALL, SPACES, spaceAsMade, type Content, type Space } from '../desk/spaces.ts';
import type { Rules } from '../desk/plan.ts';
import type { Scan } from '../desk/screen.ts';
import { Queues } from '../desk/queue.ts';
import { Ran } from '../desk/ran.ts';
import { Squawk, type Line } from '../desk/squawk.ts';
import type { Rows } from '../desk/table.ts';
import { count, groupBy, rupees } from '../ui/figures.tsx';
import { named } from '../ui/mark.ts';
import { createAlerts } from './alerts.ts';
import { chime } from './chime.ts';
import { createReadings } from './readings.ts';

type Linked = Exclude<Group, 0>;
/** Where the crosshair is and which dates are in view, passed along a link. `by` is the pane it came from. */
export interface Cross { time: Time; price: number; by: string }
export interface Range { from: Time; to: Time; by: string }
export type { Shelf } from '../desk/scene-desk.ts';
/** What the page can put in front of the desk. A scene has a market of its own, and free play waits meanwhile. */
export interface Stage { /** A market is being set, and the desk behind the word for it waits. */ setting(): boolean; /** Deals the next day of a scene, or the one that is named. */ open(scene: string, take?: number): void; /** Goes back to free play. */ leave(): void; /** Goes on to the next session of free play, with the account as it stands. */ onward(): void; /** Begins this session again with a new account. */ afresh(): void }

const FIRST = 'RELIANCE';
/** Above this pace nobody can follow each change, so panes draw a few times a second, the tape gives a summary, and no click sends an order. */
export const TOO_FAST = 10;
/** A scene is never run faster than this, so a visitor may only slow it. */
const SCENE_FASTEST = 5;
/** How fast the market runs behind the card at the door. It is alive, and it waits for the visitor. */
const GREETING: Speed = 5;
/** Panes whose name the visitor is watching for as long as they are open. */
const WATCHING = new Set(['GP', 'LAD', 'Q', 'TAPE', 'TICKET']);
/** Real milliseconds after the last touch for which a ticket still counts as in hand. */
const IN_HAND = 12_000;
/** From this width, and below this height, the ladder and the ticket each get a column. */
const SIDE_BY_SIDE = { wide: 1400, tall: 1080 };
/** Panes that need a chart's room. */
const LARGE = new Set(['HELP', 'XRAY', 'SCORE', 'SCAN']);
/** Levels of each side in which an order's place is followed. */
const QUEUED = 20;

/** What a desk remembers of a market, for when the visitor comes back to it from a scene. */
interface Memory { ran: Ran; causes: readonly Cause[]; told: Set<string>; rings: readonly Ring[]; review?: Review }
const memories = new WeakMap<Desk['feed'], Memory>();

/** `from` is when the visit begins. What the day brought before it is on the timeline, and is not called out. */
export function createShell({ feed, broker, controls, play }: Desk, { shelf, link, from = 0, stage, door = false }: { shelf?: Shelf | undefined; link?: Space | undefined; from?: Time | undefined; stage?: Stage | undefined; /** This is the page a visitor arrives at, so it greets a new one. */ door?: boolean | undefined } = {}) {
  const memory: Memory = memories.get(feed) ?? { ran: new Ran(from), causes: [], told: new Set<string>(), rings: [] };
  memories.set(feed, memory);
  const owner = getOwner(), { about } = feed, instruments = new Map(about.instruments.map((i) => [i.id, i])), exists = (id: string) => (instruments.has(id) ? id : FIRST);
  const saved = read(shelf?.read(), instruments.has(FIRST) ? FIRST : about.instruments[0]!.id);
  const [arranged, setArranged] = createSignal<Arranged>(saved.arranged), [content, setContent] = createSignal(saved.content), [groups, setGroups] = createSignal(saved.groups), [space, setSpace] = createSignal(saved.space);
  const [focused, setFocused] = createSignal(''), [zoomed, setZoomed] = createSignal<string>(), [flipped, setFlipped] = createSignal<ReadonlySet<string>>(new Set());
  const [said, setSaid] = createSignal(''), [clock, setClock] = createSignal<Clock>(feed.clock()), [account, setAccount] = createSignal<Account>(broker.account());
  const [cross, setCross] = createSignal<Partial<Record<Linked, Cross | undefined>>>({}), [range, setRange] = createSignal<Partial<Record<Linked, Range>>>({});
  const [dressed, setDressed] = createSignal(0);
  /** `keep` only turns the order that is there to the other side. */
  const [draft, setDraft] = createSignal<Draft & { asked: number; keep?: true }>();
  let history: History<Arranged> = fresh(), hush: ReturnType<typeof setTimeout> | undefined, made = 0;
  /** The speed the visitor holds, or nothing while the director drives. */
  const [held, setHeld] = createSignal(saved.pace);
  const scene = play?.scene, [standing, setStanding] = createSignal(play?.standing()), [won, setWon] = createSignal(saved.won), [calls, setCalls] = createSignal(saved.calls), review = play && (memory.review ??= createReview(play));
  // A new visitor meets a card at the door, with the market running slowly behind it. What they have met is remembered, and undo has no part in it.
  const [seen, setSeen] = createSignal<readonly Seen[]>(saved.seen), met = (what: Seen) => seen().includes(what), see = (what: Seen) => { if (!untrack(seen).includes(what)) setSeen(SEEN.filter((s) => s === what || untrack(seen).includes(s))); };
  const [returned, setReturned] = createSignal(door && !!play?.away && saved.seen.includes('start')), [greeting, setGreeting] = createSignal(returned() || (door && !saved.seen.includes('start'))), [touring, setTouring] = createSignal<number>();
  onCleanup(feed.onClock(setClock));
  onCleanup(broker.onAccount(setAccount));

  const say = (text: string) => { clearTimeout(hush); setSaid(text); hush = setTimeout(() => setSaid(''), 5000); };
  const dusk = matchMedia('(prefers-color-scheme: dark)'), [dark, setDark] = createSignal(dusk.matches), turned = () => setDark(dusk.matches);
  dusk.addEventListener('change', turned);
  onCleanup(() => dusk.removeEventListener('change', turned));
  const look = createMemo(() => arranged().look), night = createMemo(() => (look().theme === 'system' ? dark() : look().theme === 'night')), asMade = createMemo(() => { const { density } = look(); return SPACES.map((_, i) => spaceAsMade(i + 1, density)); });
  const holds = (id: string): Content => ({ ...asMade().find((s) => s.content[id])?.content[id], ...content()[id] }), hold = (id: string, to: Content) => setContent((all) => ({ ...all, [id]: { ...all[id], ...to } }));

  createEffect(() => { groupBy(look().grouping); });
  // Only panes that some layout still has are remembered, along with any that undo could bring back in this visit.
  createEffect(() => { const now: Saved = { v: 1, arranged: arranged(), won: won(), calls: calls(), seen: seen(), content: content(), groups: groups(), space: space(), ...(held() ? { pace: held()! } : {}) }; shelf?.write(JSON.stringify(now)); });

  /** Every change that undo covers comes through here. `run` joins the steps of one drag. */
  function alter(what: string, to: Partial<Arranged>, run = false): void { const was = arranged(); history = note(history, was, what, run); setArranged({ ...was, ...to }); }
  const arrange = (what: string, to: Node | undefined, run = false) => { if (to !== root()) alter(what, { spaces: { ...arranged().spaces, [space()]: to ?? null } }, run); };
  /** Brings a tab forward. That is looking and not arranging, so undo has no part in it. */
  const front = (pane: string) => { const now = root(), to = now && show(now, pane); if (to && to !== now) setArranged((a) => ({ ...a, spaces: { ...a.spaces, [space()]: to } })); };
  const turn = (step: typeof back<Arranged> | typeof again<Arranged>, word: string) => { const t = step(history, arranged()); if (!t) { say(`Nothing to ${word.toLowerCase()}`); return; } history = t.history; batch(() => { setArranged(t.to); setZoomed(undefined); }); say(`${word === 'Undo' ? 'Undone' : 'Done again'}: ${t.what}`); };

  // A workspace that has been looked at stays as it was left, with its charts where they were, until the visit ends.
  const [visited, setVisited] = createSignal<readonly number[]>([saved.space]), rootOf = (n: number): Node | undefined => { const mine = arranged().spaces[n]; return mine === undefined ? asMade()[n - 1]!.root : mine ?? undefined; };
  const root = createMemo(() => rootOf(space())), known = createMemo(() => new Map(visited().flatMap((n) => panesOf(rootOf(n))).map((p) => [p.id, p])));
  const paneOf = (id: string): PaneAt | undefined => known().get(id), here = () => panesOf(root()).find((p) => p.id === focused()) ?? stacksOf(root())[0]?.panes[0];
  const nameIn = (p: PaneAt | undefined): string => exists(p?.link ? groups()[p.link].name : (p && holds(p.id).name) ?? groups()[1].name);
  /** Turns a pane, and all that follow it, to a name. */
  function pick(name: string, id = here()?.id): void { const p = id ? paneOf(id) : undefined, link = p ? p.link : 1; if (link) setGroups((g) => ({ ...g, [link]: { ...g[link], name } })); else hold(p!.id, { name }); }

  /** Puts a name on one of the visitor's lists, or takes it off. */
  function list(name: string, id: string): void { const { lists } = arranged(), had = lists.find((l) => l.name === name)?.ids.includes(id); alter(had ? 'took a name off a list' : 'put a name on a list', { lists: lists.map((l) => (l.name !== name ? l : { ...l, ids: had ? l.ids.filter((x) => x !== id) : [...l.ids, id] })) }); }

  // A chart's lens is a way of looking, and undo leaves it alone. The studies under a lens and what is drawn on a name are work, and undo covers them.
  const lensOf = (id: string): string => { const { lens } = holds(id); return lens && lensNames(arranged().lenses).includes(lens) ? lens : 'Price'; }, studiesOn = (id: string, lens = lensOf(id)): readonly StudyAt[] => arranged().studies[`${id}/${lens}`] ?? studiesOf(lens, arranged().lenses);
  /** Changes the studies under a chart's lens. Without any, the lens is again as it was made. */
  function restudy(id: string, what: string, to: readonly StudyAt[] | undefined, run = false): void { const { [`${id}/${lensOf(id)}`]: _, ...others } = arranged().studies; alter(what, { studies: to ? { ...others, [`${id}/${lensOf(id)}`]: [...to] } : others }, run); }
  /** Keeps what a chart shows as a lens of the visitor's own, and turns the chart to it. */
  function keepLens(id: string, name: string): void { const studies = [...studiesOn(id)], { lenses } = arranged(); batch(() => { restudy(id, 'kept a lens', undefined); setArranged((a) => ({ ...a, lenses: [...lenses.filter((l) => l.name !== name), { name, studies }] })); hold(id, { lens: name }); }); }
  function dropLens(name: string): void { alter('took away a lens', { lenses: arranged().lenses.filter((l) => l.name !== name) }); }
  const drawingsOn = (name: string): readonly Drawing[] => arranged().drawings[name] ?? [], draw = (name: string, what: string, to: Drawing[], run = false) => { const { [name]: _, ...others } = arranged().drawings; alter(what, { drawings: to.length ? { ...others, [name]: to } : others }, run); };

  /** The order on a ticket that is open, for the charts of its name. A chart may move its price, and where it is to be left. */
  const [writing, setWriting] = createSignal<{ order: Draft; move: (to: { price?: number; trigger?: number } & Exits) => void }>();
  // The size and the product in hand are the same on the ticket, on a ladder and for a click on a chart.
  const [qty, setQty] = createSignal(100), [product, setProduct] = createSignal<Product>('intraday');
  /** The order under the pointer, wherever it was pointed at. It lights in every pane. */
  const [lit, setLit] = createSignal<number>();

  const freshId = () => `p${Date.now().toString(36)}-${++made}`;
  /** Where a new pane goes. The ticket stands at the edge of the desk, the account keeps together, and the rest join the pane that has the keyboard. */
  function placed(now: Node | undefined, pane: PaneAt, from: PaneAt | undefined, apart = false): Node {
    const mine = from && stackWith(now, from.id)!.id, account = ACCOUNT.has(pane.kind) ? stacksOf(now).find((s) => s.panes.some((p) => ACCOUNT.has(p.kind)))?.id : undefined;
    if (apart && mine) return add(now, pane, mine, 'right');
    if (account) return grow(add(now, pane, account), account, 'column', ACCOUNT_TALL);
    // The ticket and the ladder are used together, so neither hides the other.
    const other = { TICKET: 'LAD', LAD: 'TICKET' }[pane.kind], beside = other && stacksOf(now).find((s) => s.panes.some((p) => p.kind === other))?.id;
    // A ladder is worth having for its rows, so on a laptop it stands beside the ticket at its full height. A high window has room for both in one column, and a narrow one has no width to give.
    if (beside) return innerWidth >= SIDE_BY_SIDE.wide && innerHeight < SIDE_BY_SIDE.tall ? dock(now, pane, 280) : add(now, pane, beside, pane.kind === 'LAD' ? 'bottom' : 'top');
    // What is long and wide goes over a chart when there is one.
    return other ? dock(now, pane, 296) : add(now, pane, (LARGE.has(pane.kind) && stacksOf(now).find((s) => s.panes.some((p) => p.kind === 'GP'))?.id) || mine || '');
  }
  /** Opens a function as a pane: the one already there when one will do, and otherwise a tab in the pane that has the keyboard. */
  function open(kind: string, more: { name?: string; interval?: Interval; apart?: boolean } = {}): string {
    const now = root(), there = panesOf(now).filter((p) => p.kind === kind);
    const found = more.apart ? undefined : there.find((p) => p.id === focused()) ?? there.find((p) => nameIn(p) === more.name) ?? there[0];
    const id = found?.id ?? freshId(), from = here();
    batch(() => {
      if (found) front(id);
      else {
        const pane: PaneAt = { id, kind, link: from?.link || (ACCOUNT.has(kind) ? 0 : 1) };
        arrange(`opened ${functionOf(kind)?.name.toLowerCase() ?? kind}`, placed(now, pane, from, more.apart));
        // One that is opened beside another of its kind begins as that one is, down to what was changed under its lenses.
        if (more.apart && from?.kind === kind) { hold(id, content()[from.id] ?? {}); const mine = Object.entries(arranged().studies).filter(([k]) => k.startsWith(`${from.id}/`)).map(([k, s]) => [`${id}/${k.slice(from.id.length + 1)}`, s] as const); if (mine.length) setArranged((a) => ({ ...a, studies: { ...a.studies, ...Object.fromEntries(mine) } })); }
      }
      if (zoomed()) setZoomed(id);
      setFocused(id);
      if (more.name) pick(more.name, id);
      if (more.interval) setIntervalOf(id, more.interval);
    });
    return id;
  }
  function shut(id: string): void {
    const p = paneOf(id), now = root();
    if (!p || !now) return;
    const beside = stackWith(now, id)!, next = beside.panes.length > 1 ? beside.panes[beside.panes.findIndex((x) => x.id === id) - 1] ?? beside.panes[1] : undefined;
    batch(() => { arrange(`closed ${functionOf(p.kind)?.name.toLowerCase() ?? 'a pane'}`, close(now, id)); if (zoomed() === id) setZoomed(undefined); setFocused(next?.id ?? panesOf(root())[0]?.id ?? ''); });
    say(`Closed ${functionOf(p.kind)?.name.toLowerCase() ?? 'a pane'}. Undo brings it back`);
  }

  const intervalOf = (id: string): Interval => { const p = paneOf(id); return p?.link && arranged().carries[p.link].interval ? groups()[p.link].interval : holds(id).interval ?? '1m'; };
  function setIntervalOf(id: string, interval: Interval): void { const p = paneOf(id); hold(id, { interval }); if (p?.link && arranged().carries[p.link].interval) setGroups((g) => ({ ...g, [p.link]: { ...g[p.link as Linked], interval } })); }

  /** Puts an order on the ticket, wherever the ticket is. Nothing is sent from here. */
  let asked = 0;
  function fill(order: Draft): void { batch(() => { if (order.instrument !== nameIn(here())) pick(order.instrument); setDraft({ ...order, asked: ++asked }); }); }
  const turnTo = (side: Draft['side']): void => { setDraft({ instrument: nameIn(here()), side, type: 'market', asked: ++asked, keep: true }); };
  const write = (order: Draft): void => { batch(() => { fill(order); open('TICKET', { name: order.instrument }); }); };
  /** A click on a price. It fills the ticket, or sends the order at once when the visitor has asked for that. */
  async function strike(order: Draft): Promise<void> {
    // Nobody can aim at a price that moves too fast to read.
    if (!arranged().rules.click || clock().speed > TOO_FAST) { write(order); return; }
    const { risk: _, ...o } = order, ack = await broker.place({ qty: qty(), product: product(), validity: 'day', ...o }), at = o.trigger ?? o.price;
    say(ack.ok ? `Sent: ${o.side === 'buy' ? 'Buy' : 'Sell'} ${count(o.qty ?? qty())} ${named(o.instrument)}${at ? ` at ${rupees(at / 100)}` : ' at market'}` : ack.refusal.says);
  }

  // Panes share one subscription for quotes, however many of them show the same name.
  const quotes = new Map<string, { at: Accessor<Quote | undefined>; set: (q: Quote) => void; users: number }>();
  let stopQuotes = () => {}, due = false;
  function askAgain(): void {
    if (due) return;
    due = true;
    queueMicrotask(() => { due = false; const before = stopQuotes, ids = [...quotes.keys()]; stopQuotes = ids.length ? feed.subscribe({ ids, quote: true }, (updates) => { batch(() => { for (const u of updates) if (u.kind === 'quote') quotes.get(u.id)?.set(u.quote); }); }) : () => {}; before(); });
  }
  onCleanup(() => { stopQuotes(); });
  function quoteOf(id: string): Accessor<Quote | undefined> {
    let q = quotes.get(id);
    if (!q) { const [at, set] = runWithOwner(owner, () => createSignal<Quote>())!; q = { at, set, users: 0 }; quotes.set(id, q); askAgain(); }
    q.users++;
    onCleanup(() => { if (--q.users === 0) queueMicrotask(() => { if (q.users === 0 && quotes.get(id) === q) { quotes.delete(id); askAgain(); } }); });
    return q.at;
  }

  const words = { named, count, rupees }, [news, setNews] = createSignal<readonly Headline[]>(feed.news());
  onCleanup(feed.onNews(setNews));
  const readings = createReadings({ feed, instruments: about.instruments, clock, quoteOf }), alerts = createMemo(() => arranged().alerts), scans = createMemo(() => arranged().scans);
  /** One that has rung is at rest until it is wanted again. That is the market's doing, and undo has no part in it. */
  const ringing = createAlerts({ feed, instruments: about.instruments, clock, news, readings, words, alerts, scans, rung: memory.rings, rang: (now, all) => {
    const last = new Map(now.map((r) => [r.key, r.time]));
    memory.rings = all;
    setArranged((a) => ({ ...a, alerts: a.alerts.map((x): Alert => { const rang = last.get(x.key); return rang === undefined ? x : { ...x, rang, ...(x.again ? {} : { rests: true as const }) }; }) }));
    if (untrack(look).sound) chime();
  } });
  /** Sets an alert, or wakes the one that waits for the same thing. */
  function alertOn(on: Awaits, again = on.of === 'news' || on.of === 'scan'): boolean {
    const all = arranged().alerts, had = all.find((x) => alike(x.on, on));
    if (had && !had.rests) { say('That alert is set already'); return false; }
    if (!had && all.length >= MOST_ALERTS) { say(`${MOST_ALERTS} alerts is as many as the desk keeps`); return false; }
    alter('set an alert', { alerts: [{ key: had?.key ?? freshId(), on, ...(again ? { again: true as const } : {}) }, ...all.filter((x) => x !== had)] });
    return true;
  }

  /** Where a name trades now. When nobody is following it, the feed is asked once. */
  const lastOf = (id: string): Promise<number> => { const known = untrack(() => quotes.get(id)?.at()); return known ? Promise.resolve(known.last) : new Promise((done) => { let stop = () => {}; stop = feed.subscribe({ ids: [id], quote: true }, (updates) => { for (const u of updates) if (u.kind === 'quote') { queueMicrotask(() => stop()); done(u.quote.last); } }); }); };

  // Every order that waits at a price is followed from its first moment, or nobody could say what stands before it.
  const lines = new Map<string, Queues>(), [moved, setMoved] = createSignal(0), resting = createMemo(() => [...new Set(account().orders.filter((o) => (o.state === 'open' || o.state === 'part filled') && o.request.price !== undefined).map((o) => o.request.instrument))], [], { equals: (a, b) => a.join() === b.join() });
  createEffect(() => {
    const ids = resting(), books = new Map<string, readonly [readonly Level[], readonly Level[]]>();
    for (const id of [...lines.keys()]) if (!ids.includes(id)) lines.delete(id);
    if (!ids.length) return;
    onCleanup(feed.subscribe({ ids, depth: QUEUED, trades: true }, (updates) => {
      const trades = new Map<string, Print[]>();
      for (const u of updates) if (u.kind === 'depth') books.set(u.id, [u.bids, u.asks]); else if (u.kind === 'trades') trades.set(u.id, u.trades);
      const { orders } = broker.account();
      for (const [id, [bids, asks]] of books) { const q = lines.get(id) ?? new Queues(); lines.set(id, q); q.hear(orders.filter((o) => o.request.instrument === id), bids, asks, trades.get(id) ?? []); }
      setMoved((n) => n + 1);
    }));
  });
  /** About how many shares stand before an order of the visitor's. */
  const aheadOf = (o: Order): number | undefined => { moved(); return lines.get(o.request.instrument)?.of(o.id); };

  // The director is told what the visitor is watching: the name in front, those in open panes and on their own lists, and the lines they drew.
  const [hand, setHand] = createSignal<string>(), [most, setMost] = createSignal<number>();
  let letGo: ReturnType<typeof setTimeout> | undefined;
  /** Whoever fills in a ticket wants the price to hold still, so time slows until the hand has been off it for a while. */
  const touch = (name: string | undefined): void => { clearTimeout(letGo); setHand(name); if (name) letGo = setTimeout(() => setHand(undefined), IN_HAND); };
  onCleanup(() => { clearTimeout(letGo); });
  const drawnOn = (id: string) => drawingsOn(id).filter((d) => d.of === 'level').map((d) => ({ id, px: Math.round(d.at[0]!.price) })), awaited = createMemo(() => ringing.awake().flatMap(({ on }) => (on.of === 'price' ? [{ id: on.id, px: on.px }] : [])));
  const cares = createMemo((): Cares => {
    const names = [...new Set([groups()[1].name, ...panesOf(root()).filter((p) => WATCHING.has(p.kind)).map(nameIn), ...arranged().lists.flatMap((l) => l.ids)])].filter((id) => instruments.has(id));
    return { names, levels: [...names.flatMap(drawnOn), ...awaited()], ...(hand() ? { writing: hand()! } : {}), ...(most() ? { most: most()! } : {}) };
  }, undefined, { equals: (a, b) => JSON.stringify(a) === JSON.stringify(b) });
  createEffect(() => { controls?.care(cares()); });

  // What the day has brought, in sentences. Each new one is called out on the squawk line, one at a time.
  const squawk = new Squawk(), toldKeys = memory.told, [causes, setCauses] = createSignal(memory.causes), [line, setLine] = createSignal<Line>();
  // What reaches the market from outside it, and how far each cause has gone today.
  const [world, setWorld] = createSignal(feed.world()), moves = createMemo(() => movesOf(about.cues, world()));
  onCleanup(feed.onWorld(setWorld));
  const phase = createMemo(() => clock().phase), cause = createMemo(() => clock().cause, undefined, { equals: (a, b) => a?.of === b?.of && a?.time === b?.time && a?.id === b?.id });
  createEffect(() => { const c = cause(); if (c && c !== untrack(causes).at(-1)) memory.causes = setCauses((all) => [...all, c]); });
  const orders = createMemo(() => account().orders, undefined, { equals: (a, b) => a.length === b.length && a.every((o, i) => { const x = b[i]!; return o.state === x.state && o.filled === x.filled && o.request.price === x.request.price && o.request.trigger === x.request.trigger; }) });
  const watched = createMemo(() => new Set([...cares().names, ...orders().map((o) => o.request.instrument)]), undefined, { equals: (a, b) => a.size === b.size && [...a].every((x) => b.has(x)) });
  // A sentence that says what it said before is the same one, so that its row is not made again under a finger.
  const keyOf = (l: { id: string; px: number }) => `${l.id} ${l.px}`, sentences = new Map<string, Happening>(), same = (h: Happening): Happening => { const was = sentences.get(h.key); if (was && was.text === h.text && was.time === h.time) return was; sentences.set(h.key, h); return h; };
  const story = createMemo((): readonly Happening[] => { phase(); return happened(feed.clock().time, { day: about.day, account: { orders: orders(), fills: broker.account().fills }, news: news().filter((h) => !h.instrument || watched().has(h.instrument)), causes: causes(), lines: new Set(cares().names.flatMap(drawnOn).map(keyOf)), rings: ringing.rings(), awaited: new Set(awaited().map(keyOf)) }, words).map(same); });
  const ahead = createMemo((): readonly Coming[] => { phase(); return coming(feed.clock().time, about.day, broker.squareOff, about.due, words); });
  let turning: ReturnType<typeof setTimeout> | undefined;
  const callOut = () => { const now = performance.now(); setLine(squawk.at(now)); clearTimeout(turning); const wait = squawk.next(now); if (wait !== undefined) turning = setTimeout(callOut, wait + 10); };
  onCleanup(() => { clearTimeout(turning); });
  createEffect(() => { let any = false; for (const h of story()) { if (toldKeys.has(h.key)) continue; toldKeys.add(h.key); if (h.time >= from) { squawk.push(h, performance.now()); any = true; } } if (any) callOut(); });

  // How the day ran, for the timeline.
  const { ran } = memory, [drawn, setDrawn] = createSignal(0);
  createEffect(() => { if (ran.hear(clock(), account().funds.worth)) setDrawn((n) => n + 1); });
  /** The moment the desk is looking back at. The market goes on meanwhile. */
  const [past, setPast] = createSignal<Time>(), lookBack = (time: Time | undefined) => { setPast(time === undefined ? undefined : Math.max(about.day[0]!.from, Math.min(feed.clock().time, Math.round(time)))); };

  // The day of a name as a line, a point for every five minutes. Quotes carry it on, so the feed is asked only for what came before.
  const sparks = new Map<string, Accessor<readonly number[]>>(), STRETCH = 300;
  function sparkOf(id: string): Accessor<readonly number[]> {
    const known = sparks.get(id);
    if (known) return known;
    const [line, setLine] = runWithOwner(owner, () => createSignal<readonly number[]>([]))!, stretch = () => Math.floor(feed.clock().time / STRETCH), points = new Map<number, number>();
    void feed.candles(id, '5m', Math.floor(feed.clock().time / 86_400) * 86_400, Infinity).then((past) => { for (const b of past) { const at = Math.floor(b.time / STRETCH); if (!points.has(at)) points.set(at, b.close); } draw(); });
    const draw = () => { setLine([...points].sort(([a], [b]) => a - b).map(([, px]) => px)); };
    runWithOwner(owner, () => { const quote = quoteOf(id); createEffect(() => { const q = quote(), at = stretch(), fresh = !points.has(at); if (!q || (!q.volume && instruments.get(id)!.kind === 'share')) return; points.set(at, q.last); if (fresh) draw(); }); });
    sparks.set(id, line);
    return line;
  }

  /** What a kept layout says of its panes goes where each part belongs. The studies are part of the change that laid it. */
  function unpack({ content: held }: Space): void {
    setContent((all) => ({ ...all, ...Object.fromEntries(Object.entries(held).map(([id, { sets: _, ...rest }]) => [id, rest])) }));
    const studies = Object.fromEntries(Object.entries(held).flatMap(([id, { sets }]) => Object.entries(sets ?? {}).map(([lens, s]) => [`${id}/${lens}`, s])));
    // A lens of somebody else's comes with their layout, and joins the visitor's own.
    const known = lensNames(arranged().lenses), theirs = new Map(Object.values(held).flatMap(({ lens, sets }) => (lens && sets?.[lens] && !known.includes(lens) ? [[lens, sets[lens]] as const] : [])));
    if (Object.keys(studies).length) setArranged((a) => ({ ...a, studies: { ...a.studies, ...studies }, lenses: [...a.lenses, ...[...theirs].map(([name, s]) => ({ name, studies: [...s] }))] }));
  }

  // A scene waits for the visitor before it runs, and is over for good. Free play is always on.
  const stood = createMemo(() => standing()?.state ?? 'on'), [covered, setCovered] = createSignal(stood() !== 'on'), [eager, setEager] = createSignal(false);
  if (play) onCleanup(play.onStanding(setStanding));
  createEffect(() => { if (stood() === 'ready' && eager()) play!.begin(); });
  createEffect(() => { if (account().orders.length) see('sent'); });
  createEffect(on(stood, (now) => { setCovered(now !== 'on'); if (now === 'over' && scene) { const { medal, score } = untrack(standing)!; setWon((all) => ({ ...all, [scene.id]: wonAfter(all[scene.id], medal, score) })); } }, { defer: true }));

  // One session's guesses are counted once, whichever window or desk comes to hear the truth first.
  createEffect(() => { const x = review?.xray(); if (!x || !review || review.counted) return; review.counted = true; setCalls((was) => callsAfter(was, review.guesses(), x.answers)); });

  const over = scene ? 'The scene is over' : 'The day is over', paused = createMemo(() => clock().speed === 0), speeds: readonly Speed[] = scene ? SPEEDS.filter((s) => s <= SCENE_FASTEST) : SPEEDS;
  const turns = (does: (c: NonNullable<typeof controls>) => void) => { if (stood() === 'over') say(over); else if (stood() !== 'on') say('The scene has not begun'); else if (controls) does(controls); else say('This feed runs on its own clock'); };
  /** Holds one speed. */
  const run = (to: Speed) => turns((c) => { setHeld(to); c.speed(to); }), direct = () => turns((c) => { setHeld(undefined); c.direct(); }), goOn = () => { const to = held(); if (to === undefined) controls?.direct(); else controls?.speed(to); };
  // A market that was held still stays so behind the card, and after it.
  let calmed = greeting();
  createEffect(on(greeting, (up) => { if (up && clock().speed === 0) return; if (up) controls?.speed(GREETING); else if (calmed) goOn(); calmed = up; }, { defer: true }));
  /** What a key or a button for an order begins with. A visitor's first one is sized from what their own rule lets it lose, with its stop already in place. */
  const begun = (order: Draft): Draft => (door && !met('sent') ? { instrument: order.instrument, side: order.side, type: 'market', risk: arranged().rules.risk } : order);
  return {
    feed, broker, controls, play, stage, scene, standing, stood, won, calls, review, about, world, moves,
    /** What to say of a session that has ended. */
    over,
    /** Whether a card stands over the desk: a scene's beginning, or its end. */
    covered: () => covered() || greeting(), uncover: (off: boolean) => setCovered(!off),
    /** What a visitor has met already, the card at the door, and the stop of the tour they are at. */
    door, met, see, greeting, /** The morning before the visit is still being played. */ early: () => clock().time < from, greet: (up: boolean) => { if (!up) see('start'); else if (stood() !== 'on') return; batch(() => { setTouring(undefined); setReturned(false); setGreeting(up); }); }, /** Whether the card is the one for a visitor whose account goes on from an earlier session. */ returned, touring, tour: setTouring, begun,
    /** Starts the scene, now or as soon as it is ready. */
    begin: () => setEager(true), eager, simulated: about.simulated, instrument: (id: string): Instrument => instruments.get(id)!, has: (id: string) => instruments.has(id),
    arranged, look, night, root, space, visited, rootOf, focused, zoomed, flipped, said, clock, account, draft, groups, holds, hold, say, alter, list, arrange, front, open, shut, pick, paneOf, here, nameIn, intervalOf, setIntervalOf, fill, write, turnTo, strike, aheadOf, writing, setWriting, qty, setQty, product, setProduct, lit, setLit, lensOf, studiesOn, restudy, keepLens, dropLens, drawingsOn, draw, quoteOf, lastOf, sparkOf, setFocused, freshId, dressed, touch, story, ahead, watched, readings, ringing: ringing.calls, hush: ringing.hush, alertOn, news, line, words, past, lookBack, held, setMost,
    ran: () => { drawn(); return ran; },
    /** Said once the page has its new colours, so that a canvas can read them. */
    dressedNow: () => setDressed((n) => n + 1),
    /** Turns to a workspace. */
    go: (at: number) => batch(() => { if (!visited().includes(at)) setVisited([...visited(), at]); setSpace(at); setZoomed(undefined); setFocused(panesOf(root())[0]?.id ?? ''); }),
    rule: (what: string, to: Partial<Rules>) => alter(what, { rules: { ...arranged().rules, ...to } }),
    dress: (what: string, to: Partial<Look>) => alter(what, { look: { ...look(), ...to } }),
    rekey: (what: string, keys: Keys) => alter(what, { keys }),
    /** Changes one alert, or without anything to change it to, takes it away. */
    realert: (what: string, key: string, to: Partial<Alert> | undefined, run = false) => alter(what, { alerts: arranged().alerts.flatMap((a) => (a.key !== key ? [a] : to ? [Object.fromEntries(Object.entries({ ...a, ...to }).filter(([, v]) => v !== undefined)) as unknown as Alert] : [])) }, run),
    /** Changes the visitor's own scans. */
    rescan: (what: string, to: Scan[], run = false) => alter(what, { scans: to }, run),
    /** Panes that were on one thing go to what it is called now. */
    follow: (was: string, now: string) => setContent((all) => Object.fromEntries(Object.entries(all).map(([id, c]) => [id, c.choice === was ? { ...c, choice: now } : c]))),
    link: (id: string, link: Group) => { const now = root(); if (!now) return; const name = nameIn(paneOf(id)); batch(() => { arrange(link ? 'changed a link' : 'let a pane go its own way', change(now, id, { link })); if (!link) hold(id, { name }); }); },
    carry: (group: Linked, to: Partial<Carries>) => alter('changed what a link carries', { carries: { ...arranged().carries, [group]: { ...arranged().carries[group], ...to } } }),
    undo: () => turn(back, 'Undo'), redo: () => turn(again, 'Redo'),
    zoom: (id = focused()) => { if (paneOf(id)) batch(() => { front(id); setFocused(id); setZoomed(zoomed() ? undefined : id); }); },
    flip: (id = focused()) => { if (paneOf(id)) setFlipped((was) => { const now = new Set(was); if (!now.delete(id)) now.add(id); return now; }); },
    /** Puts a layout on the workspace that is open, under ids of its own. */
    lay: (what: string, laid: Space) => { const mine = renamed(laid, freshId()); batch(() => { arrange(what, mine.root); unpack(mine); setZoomed(undefined); setFocused(panesOf(mine.root)[0]?.id ?? ''); }); },
    /** The workspace as it stands, to be kept or sent. */
    laid: (): Space | undefined => { const now = root(); return now && { root: now, content: Object.fromEntries(panesOf(now).flatMap((p) => { const sets = Object.fromEntries(Object.entries(arranged().studies).flatMap(([k, s]) => (k.startsWith(`${p.id}/`) ? [[k.slice(p.id.length + 1), s]] : []))), lens = lensOf(p.id); if (arranged().lenses.some((l) => l.name === lens)) sets[lens] = [...studiesOn(p.id)]; const c = { ...holds(p.id), ...(Object.keys(sets).length ? { sets } : {}) }; return Object.keys(c).length ? [[p.id, c]] : []; })) }; },
    paused, pause: () => turns((c) => { if (clock().speed === 0) goOn(); else c.speed(0); }), run, direct, skip: () => turns((c) => { if (scene) say('A scene has nothing to skip'); else c.skip(); }),
    /** Holds the speed it runs at, or the nearest one below that can be held. */
    holdPace: () => run(speeds.findLast((s) => s <= clock().speed) ?? speeds[0]!),
    /** Holds the next speed up or down from the one it runs at. */
    pace: (way: 1 | -1) => { const now = held() ?? clock().speed; run((way > 0 ? speeds.find((s) => s > now) : speeds.findLast((s) => s < now)) ?? speeds[way > 0 ? speeds.length - 1 : 0]!); }, speeds,
    step: (seconds: number) => turns((c) => { if (clock().speed) c.speed(0); c.step(seconds); }),
    /** What a link passes on besides names. A pane hears what others in its group did, when the group carries it. */
    cross: (id: string): Cross | undefined => { const p = paneOf(id), c = p?.link ? cross()[p.link] : undefined; return p?.link && arranged().carries[p.link].crosshair && c?.by !== id ? c : undefined; },
    point: (id: string, at: { time: Time; price: number } | undefined) => { const link = untrack(() => paneOf(id)?.link); if (link) setCross((all) => ({ ...all, [link]: at && { ...at, by: id } })); },
    range: (id: string): Range | undefined => { const p = paneOf(id), r = p?.link ? range()[p.link] : undefined; return p?.link && arranged().carries[p.link].range && r?.by !== id ? r : undefined; },
    rangeTo: (id: string, from: Time, to: Time) => { const link = untrack(() => paneOf(id)?.link); if (link) setRange((all) => ({ ...all, [link]: { from, to, by: id } })); },
    start: () => { if (link) { const mine = renamed(link, freshId()); batch(() => { arrange('opened a layout from a link', mine.root); unpack(mine); }); say('This layout came with the link. Undo gives yours back'); } setFocused(panesOf(root()).find((p) => p.kind === 'WL')?.id ?? panesOf(root())[0]?.id ?? ''); if (greeting()) controls?.speed(GREETING); else if (controls) goOn(); },
  };
}
export type Shell = ReturnType<typeof createShell>;
export const ShellContext = createContext<Shell>();
export const useShell = (): Shell => useContext(ShellContext)!;

/** What a pane is given: its place on the desk, and what its link or it alone says it is on. */
export interface PaneUse {
  readonly id: string; kind: string; name: Accessor<string>; interval: Accessor<Interval>; choice: Accessor<string | undefined>; sort: Accessor<string | undefined>;
  /** False while it is behind another tab, turned over or on another workspace, when it needs no prices. */
  shown: Accessor<boolean>;
  pick(name: string): void; setInterval(i: Interval): void; choose(what: string): void; order(by: string | undefined): void;
  /** Hands over the numbers behind the picture, for the other face of the pane. */
  tell(rows: Accessor<Rows>): void;
}
