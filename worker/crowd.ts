/** The crowd: visitors' bets on tomorrow, kept with a random number and nothing else, and their medians once a day has closed. */
import places from '../packages/graded-forecast/places.json' with { type: 'json' };
import { dayOf, openDay, textOf } from '../packages/graded-forecast/core/days.ts';

export interface Env { DB: D1Database; BET_LIMIT?: RateLimit }
interface Bet { day: string; city: string; temp: number; rain: number | null; device: string }

const LONGEST = 1000, KEPT = 30, COLDEST = -20, WARMEST = 55;
/** With fewer bets than this a city has a count and no median, so that nobody can read one visitor's own bet. */
const FEWEST = 5;
const TABLE = 'CREATE TABLE IF NOT EXISTS forecast_bets (day TEXT NOT NULL, city TEXT NOT NULL, device TEXT NOT NULL, temp REAL NOT NULL, rain REAL, sent_at TEXT NOT NULL, PRIMARY KEY (day, city, device))';
/** The middle bet, or the mean of the middle two. */
const middle = (what: 'temp' | 'rain') =>
  `SELECT city, n, AVG(x) AS middle FROM (SELECT city, ${what} AS x, ROW_NUMBER() OVER (PARTITION BY city ORDER BY ${what}) AS i, COUNT(*) OVER (PARTITION BY city) AS n FROM forecast_bets WHERE day = ? AND ${what} IS NOT NULL) WHERE i IN ((n + 1) / 2, (n + 2) / 2) GROUP BY city, n`;

const headers = { 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', 'referrer-policy': 'same-origin' };
const no = (error: string, status: number) => Response.json({ error }, { status, headers });
const isDay = (x: unknown): x is string => typeof x === 'string' && /^\d{4}-\d\d-\d\d$/.test(x) && !Number.isNaN(dayOf(x)) && textOf(dayOf(x)) === x;
const between = (x: unknown, low: number, high: number): x is number => typeof x === 'number' && x >= low && x <= high;

/** The bet in a request's body, or what is wrong with it. */
export function readBet(text: string): Bet | string {
  let b: Record<string, unknown> | null;
  try { b = JSON.parse(text) as typeof b; } catch { return 'That bet could not be read.'; }
  if (typeof b !== 'object' || b === null || b['v'] !== 1) return 'That bet could not be read.';
  const { day, city, temp, rain, device } = b, place = places.find((p) => p.id === city);
  if (!isDay(day)) return 'A bet needs a day.';
  if (!place) return 'A bet needs one of the thirty cities.';
  if (!between(temp, COLDEST, WARMEST)) return `A temperature is between ${COLDEST} and ${WARMEST} degrees.`;
  if (rain !== null && !(place.rain && between(rain, 0, 1))) return place.rain ? 'A chance of rain is between 0 and 1.' : 'Rain is not graded in this city.';
  if (typeof device !== 'string' || !/^[0-9a-f]{32}$/.test(device)) return 'A bet needs its random number.';
  return { day, city: place.id, temp, rain, device };
}

/** A request's body, or null when it is longer than any bet. The rest of a long one is never read. */
async function short(request: Request): Promise<string | null> {
  const parts: Uint8Array[] = [];
  let size = 0;
  for await (const part of request.body ?? []) { size += part.length; if (size > LONGEST) return null; parts.push(part); }
  return new Blob(parts).text();
}

async function bet(request: Request, env: Env, now: number): Promise<Response> {
  if (request.method !== 'POST') return no('Send a bet here.', 405);
  const origin = request.headers.get('origin');
  if (origin && origin !== new URL(request.url).origin) return no('This bet comes from another site.', 403);
  if (Number(request.headers.get('content-length') ?? 0) > LONGEST) return no('That is too long.', 413);
  if (await tooMany(request, env)) return no('Too many bets in a row. Wait a minute.', 429);
  const text = await short(request);
  if (text === null) return no('That is too long.', 413);
  const read = readBet(text);
  if (typeof read === 'string') return no(read, 400);
  if (dayOf(read.day) !== openDay(now)) return no(dayOf(read.day) < openDay(now) ? 'Betting on that day has closed.' : 'Betting on that day has not opened yet.', 409);
  await env.DB.batch([
    env.DB.prepare(TABLE),
    env.DB.prepare('DELETE FROM forecast_bets WHERE day < ?').bind(textOf(openDay(now) - KEPT)),
    // The first bet stands, as it does on the page.
    env.DB.prepare('INSERT INTO forecast_bets (day, city, device, temp, rain, sent_at) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT DO NOTHING').bind(read.day, read.city, read.device, read.temp, read.rain, new Date(now).toISOString()),
  ]);
  return new Response(null, { status: 204, headers });
}

/** For each city, in the order of places.json: how many bets a closed day has, and their medians. */
async function crowd(request: Request, env: Env, now: number): Promise<Response> {
  if (request.method !== 'GET') return no('The crowd can only be read.', 405);
  const day = new URL(request.url).searchParams.get('day');
  if (!isDay(day)) return no('Ask for a day, such as ?day=2026-12-28.', 400);
  if (dayOf(day) >= openDay(now)) return no('Betting on that day is still open, so that nobody follows the crowd.', 409);
  if (await tooMany(request, env)) return no('Too many questions in a row. Wait a minute.', 429);
  const [, warm, wet] = await env.DB.batch<{ city: string; n: number; middle: number }>([env.DB.prepare(TABLE), env.DB.prepare(middle('temp')).bind(day), env.DB.prepare(middle('rain')).bind(day)]);
  const of = (rows: typeof warm, places_: number) => places.map((p) => { const r = rows!.results.find((x) => x.city === p.id); return r && r.n >= FEWEST ? Number(r.middle.toFixed(places_)) : null; });
  return Response.json({ v: 1, day, n: places.map((p) => warm!.results.find((r) => r.city === p.id)?.n ?? 0), temp: of(warm, 2), rain: of(wet, 3) }, { headers });
}

/** The address is asked for only to slow down whoever sends too much, and is not kept. */
const tooMany = async (request: Request, env: Env): Promise<boolean> => !!env.BET_LIMIT && !(await env.BET_LIMIT.limit({ key: request.headers.get('cf-connecting-ip') ?? 'local' })).success;

export const bets = (request: Request, env: Env, now = Date.now()): Promise<Response> => (new URL(request.url).pathname === '/api/forecast/bet' ? bet : crowd)(request, env, now);
