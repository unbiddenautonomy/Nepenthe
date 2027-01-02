import type { Account, Ack, Broker, Done, MarginQuote, Note, Passbook } from './broker.ts';
import type { Before, Candle, Clock, Controls, Crowd, Feed, Headline, Papers, Print, TradedAt, Update, World } from './feed.ts';
import type { Play, Standing } from './play.ts';
import type { Channel, FromMarket, Question, ToMarket } from './messages.ts';
import type { Question as Guess, Traced, Xray } from './xray.ts';

export interface Desk { feed: Feed; broker: Broker; /** Only a market with a clock to turn has them. */ controls?: Controls; /** Only a market that offers more than trading has it. */ play?: Play }

/** A window's end of the two contracts. It resolves once the market has said what it is. */
export function connect(channel: Channel<ToMarket, FromMarket>): Promise<Desk> {
  return new Promise((ready) => {
    let clock: Clock, account: Account, news: readonly Headline[] = [], world: World, standing: Standing | undefined, numbers = 0;
    const asked = new Map<number, { answer: (value: never) => void; fail: (why: Error) => void }>(), watching = new Map<number, (updates: Update[]) => void>();
    const clocks = new Set<(c: Clock) => void>(), accounts = new Set<(a: Account) => void>(), wires = new Set<(all: readonly Headline[]) => void>(), worlds = new Set<(now: World) => void>(), standings = new Set<(now: Standing) => void>();
    const ask = <T>(question: Question): Promise<T> => new Promise((answer, fail) => { const n = ++numbers; asked.set(n, { answer, fail }); channel.post({ kind: 'ask', ask: n, question }); });
    const hear = <T>(all: Set<T>, on: T) => { all.add(on); return () => { all.delete(on); }; };

    channel.listen((m) => {
      if (m.kind === 'frame') {
        // Everything is up to date before anyone is told, so whoever hears first can read the rest.
        if (m.clock) clock = m.clock;
        if (m.account) account = m.account;
        if (m.news) news = [...news, ...m.news];
        if (m.world) world = m.world;
        if (m.standing) standing = m.standing;
        for (const u of m.updates) watching.get(u.watch)?.(u.updates);
        if (m.account) for (const on of accounts) on(account);
        if (m.news) for (const on of wires) on(news);
        if (m.world) for (const on of worlds) on(m.world);
        if (m.clock) for (const on of clocks) on(clock);
        if (m.standing) for (const on of standings) on(m.standing);
      } else if (m.kind === 'about') {
        const { about } = m;
        clock = m.clock;
        account = m.account;
        news = m.news;
        world = m.world;
        standing = m.play?.standing;
        ready({
          feed: {
            about,
            clock: () => clock,
            onClock: (on) => hear(clocks, on),
            subscribe(what, on) {
              const watch = ++numbers;
              watching.set(watch, on);
              channel.post({ kind: 'watch', watch, what });
              return () => { if (watching.delete(watch)) channel.post({ kind: 'unwatch', watch }); };
            },
            candles: (id, interval, from, to) => ask<Candle[]>({ kind: 'candles', id, interval, from, to }),
            traded: (id) => ask<TradedAt>({ kind: 'traded', id }),
            prints: (id, from, to) => ask<Print[]>({ kind: 'prints', id, from, to }),
            crowd: () => ask<Crowd>({ kind: 'crowd' }),
            before: () => ask<Before[]>({ kind: 'before' }),
            papers: (sessions) => ask<Papers[]>({ kind: 'papers', sessions }),
            news: () => news,
            onNews: (on) => hear(wires, on),
            world: () => world,
            onWorld: (on) => hear(worlds, on),
          },
          broker: {
            paper: true, squareOff: m.squareOff,
            place: (order) => ask<Ack>({ kind: 'place', order }),
            change: (id, change) => ask<Ack>({ kind: 'change', id, change }),
            cancel: (id) => ask<Ack>({ kind: 'cancel', id }),
            margin: (orders) => ask<MarginQuote>({ kind: 'margin', orders }),
            protect: (instrument, product, exits) => ask<Done>({ kind: 'protect', instrument, product, exits }),
            convert: (instrument, from, qty) => ask<Done>({ kind: 'convert', instrument, from, qty }),
            note: () => ask<Note>({ kind: 'note' }),
            ...(m.play && !m.play.scene ? { passbook: () => ask<Passbook>({ kind: 'passbook' }) } : {}),
            account: () => account,
            onAccount: (on) => hear(accounts, on),
          },
          ...(about.can.clockControl ? { controls: {
            speed: (speed) => { channel.post({ kind: 'speed', speed }); }, direct: () => { channel.post({ kind: 'direct' }); }, step: (seconds) => { channel.post({ kind: 'step', seconds }); },
            skip: () => { channel.post({ kind: 'skip' }); }, care: (cares) => { channel.post({ kind: 'care', cares }); },
          } } : {}),
          ...(m.play ? { play: { scenes: m.play.scenes, ...(m.play.scene ? { scene: m.play.scene } : {}), ...(m.play.away ? { away: m.play.away } : {}), ...(m.play.next ? { next: m.play.next } : {}), standing: () => standing!, onStanding: (on) => hear(standings, on), begin: () => { channel.post({ kind: 'begin' }); }, end: () => { channel.post({ kind: 'end' }); }, questions: () => ask<Guess[]>({ kind: 'questions' }), xray: () => ask<Xray>({ kind: 'xray' }), traced: (id) => ask<Traced>({ kind: 'traced', id }) } } : {}),
        });
      } else {
        const waiting = asked.get(m.ask);
        asked.delete(m.ask);
        if (m.kind === 'answer') waiting?.answer(m.value as never); else waiting?.fail(new Error(m.says));
      }
    });
    channel.post({ kind: 'hello' });
  });
}
