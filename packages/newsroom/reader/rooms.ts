import { TICKERS, type Ticker } from '@nepenthe/market-core';

/** How people name each room, and one description of it for headlines that do not. */
export const ROOMS: Record<Ticker, { names: string[]; aliases: string[]; about: string }> = {
  CLUB: {
    names: ['club', 'nightclub'], aliases: ['dance floor', 'dancefloor', 'dj', 'djs', 'disco', 'sound system', 'dancers'],
    about: 'A nightclub with a DJ, a dance floor, loud music, a bar and a queue at the door.',
  },
  REST: {
    names: ['restaurant'], aliases: ['chef', 'chefs', 'kitchen', 'waiter', 'waiters', 'waitress', 'diners', 'diner', 'menu', 'bistro'],
    about: 'A restaurant with a chef, a kitchen, waiters, tables of diners, a menu and food.',
  },
  FLAT: {
    names: ['flat', 'apartment'], aliases: ['flatmate', 'flatmates', 'tenant', 'tenants', 'landlord', 'rent', 'mortgage'],
    about: 'A flat where a couple live at home, with a landlord, rent, household bills, a boiler and neighbours.',
  },
  GRGE: {
    names: ['garage'], aliases: ['mechanic', 'mechanics', 'lap', 'laps', 'lap record', 'pit stop', 'racing car', 'race car', 'racing driver', 'engine'],
    about: 'A garage where mechanics repair and race cars, with engines, tyres, a track, drivers and lap times.',
  },
  PRLR: {
    names: ['parlour', 'parlor'], aliases: ['chess', 'checkers', 'draughts', 'backgammon', 'board game', 'board games', 'dice', 'grandmaster', 'checkmate'],
    about: 'A parlour for board games, with chess, cards, dice, checkers and tournaments between players.',
  },
  DECK: {
    names: ['drone deck', 'deck'], aliases: ['drone', 'drones', 'propeller', 'propellers', 'roof', 'rooftop'],
    about: 'A deck on the roof where pilots fly drones, with batteries, propellers, wind, landings and parcel deliveries.',
  },
};
const WHOLE_HOUSE = ['house', 'building', 'lift', 'every room', 'all the rooms', 'whole place'];

/** A line in lower case with its punctuation gone and a space at each end, so whole words can be looked for. */
export const plain = (text: string): string => ` ${text.toLowerCase().replace(/[’']s\b/g, '').replace(/[’']/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim()} `;

const first = (line: string, groups: [Ticker, string[]][]): Ticker | null => {
  let best: Ticker | null = null, at = Infinity;
  for (const [ticker, words] of groups) for (const w of words) { const i = line.indexOf(` ${w} `); if (i >= 0 && i < at) { at = i; best = ticker; } }
  return best;
};

/** The room a line names. A room's own name beats a word that only suggests one, and the first named wins. */
export function namedRoom(text: string): Ticker | '*' | null {
  const line = plain(text), each = (k: 'names' | 'aliases') => TICKERS.map((t): [Ticker, string[]] => [t.id, ROOMS[t.id][k]]);
  return first(line, each('names')) ?? first(line, each('aliases')) ?? (WHOLE_HOUSE.some((w) => line.includes(` ${w} `)) ? '*' : null);
}

/** The line as the model reads it, with the room's name taken out: which room it is should not colour whether the news is good. */
export const unnamed = (text: string): string => text.replace(/\b(the )?(drone deck|nightclub|club|restaurant|flat|apartment|garage|parlour|parlor)\b/gi, 'it');

export const NEAR = { least: 0.35, lead: 0.05 };
/** The room a line is closest to in meaning, if it is close enough and clearly closer than the next. */
export function nearestRoom(vector: ArrayLike<number>, rooms: Record<Ticker, ArrayLike<number>>): Ticker | null {
  const ranked = TICKERS.map((t) => ({ id: t.id, near: dot(vector, rooms[t.id]) })).sort((a, b) => b.near - a.near);
  return ranked[0]!.near >= NEAR.least && ranked[0]!.near - ranked[1]!.near >= NEAR.lead ? ranked[0]!.id : null;
}

/** For vectors of length 1 this is the cosine. */
export function dot(a: ArrayLike<number>, b: ArrayLike<number>): number {
  let sum = 0;
  for (let i = 0; i < a.length; i++) sum += a[i]! * b[i]!;
  return sum;
}
