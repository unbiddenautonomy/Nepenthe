import type { Account, Exits, OrderChange, OrderRequest, Product } from './broker.ts';
import type { Away, SceneBrief, SceneNow, Standing } from './play.ts';
import type { About, Cares, Clock, Headline, Interval, Time, Update, Watch, World } from './feed.ts';

/**
 * How the two contracts travel: from the thread that runs the market to a window, and back. A question carries a number, and
 * its answer the same one.
 */
export type Question =
  | { kind: 'place'; order: OrderRequest }
  | { kind: 'change'; id: number; change: OrderChange }
  | { kind: 'cancel'; id: number }
  | { kind: 'margin'; orders: OrderRequest[] }
  | { kind: 'protect'; instrument: string; product: Product; exits: Exits }
  | { kind: 'convert'; instrument: string; from: Product; qty: number }
  | { kind: 'note' }
  | { kind: 'passbook' }
  | { kind: 'papers'; sessions: number }
  | { kind: 'traded'; id: string }
  | { kind: 'prints'; id: string; from: Time; to: Time }
  | { kind: 'candles'; id: string; interval: Interval; from: Time; to: Time }
  | { kind: 'crowd' } | { kind: 'before' }
  | { kind: 'questions' }
  | { kind: 'xray' }
  | { kind: 'traced'; id: string };
export type ToMarket =
  | { kind: 'hello' }
  | { kind: 'ask'; ask: number; question: Question }
  | { kind: 'watch'; watch: number; what: Watch }
  | { kind: 'unwatch'; watch: number }
  | { kind: 'speed'; speed: number }
  | { kind: 'direct' }
  | { kind: 'step'; seconds: number }
  | { kind: 'skip' }
  | { kind: 'care'; cares: Cares }
  | { kind: 'begin' }
  | { kind: 'end' };

/** What has changed since the last one. Its parts belong to one moment, so a fill reaches the blotter with the trade that made it. */
export interface Frame { kind: 'frame'; clock?: Clock; account?: Account; /** Lines the wire has printed since. */ news?: Headline[]; world?: World; standing?: Standing; updates: { watch: number; updates: Update[] }[] }
export type FromMarket =
  | { kind: 'about'; about: About; clock: Clock; account: Account; news: Headline[]; world: World; squareOff: Time; play?: { scenes: SceneBrief[]; scene?: SceneNow; away?: Away; next?: string; standing: Standing } }
  | { kind: 'answer'; ask: number; value: unknown }
  | { kind: 'fault'; ask: number; says: string }
  | Frame;

/** Anything that carries messages both ways: a worker, or a port to another window. */
export interface Channel<Out, In> { post(message: Out): void; listen(on: (message: In) => void): void }
