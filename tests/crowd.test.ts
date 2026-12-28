import assert from 'node:assert/strict';
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import { test } from 'node:test';
import places from '../packages/graded-forecast/places.json' with { type: 'json' };
import { closesAt, dayOf } from '../packages/graded-forecast/core/days.ts';
import { bets, type Env } from '../worker/crowd.ts';

const SITE = 'https://example.com', DAY = '2026-12-28', OPEN = Date.parse('2026-12-27T12:00:00+05:30'), CLOSED = closesAt(dayOf(DAY));
const device = (n: number) => n.toString(16).padStart(32, '0');
const good = { v: 1, day: DAY, city: 'delhi', temp: 21.5, rain: 0.2, device: device(1) };

/** A real SQLite, which is what the site's database is, behind the few calls that the Worker makes. */
function world(limit?: () => boolean) {
  const file = new DatabaseSync(':memory:');
  const prepare = (sql: string) => { const with_ = (...values: SQLInputValue[]) => ({ run: () => ({ results: file.prepare(sql).all(...values) }), bind: with_ }); return with_(); };
  const DB = { prepare, batch: async (all: { run: () => unknown }[]) => all.map((one) => one.run()) };
  const env = { DB, ...(limit ? { BET_LIMIT: { limit: async () => ({ success: limit() }) } } : {}) } as unknown as Env;
  const send = (body: unknown, now = OPEN, more: Record<string, string> = {}) =>
    bets(new Request(`${SITE}/api/forecast/bet`, { method: 'POST', body: typeof body === 'string' || body instanceof Uint8Array ? body as string : JSON.stringify(body), headers: { origin: SITE, 'cf-connecting-ip': '203.0.113.7', ...more } }), env, now);
  const ask = (day: string, now = CLOSED) => bets(new Request(`${SITE}/api/forecast/crowd?day=${day}`), env, now);
  return { file, send, ask, rows: () => file.prepare('SELECT * FROM forecast_bets ORDER BY day, city, device').all() };
}
const at = (id: string) => places.findIndex((p) => p.id === id);
interface Crowd { v: number; day: string; n: number[]; temp: (number | null)[]; rain: (number | null)[] }

test('a bet is kept with the table’s six columns and nothing else, and the first one stands', async () => {
  const { send, rows, file } = world();
  assert.equal((await send(good)).status, 204);
  assert.equal((await send({ ...good, temp: 30, name: 'Asha' })).status, 204);
  assert.deepEqual(rows().map((r) => ({ ...r })), [{ day: DAY, city: 'delhi', device: device(1), temp: 21.5, rain: 0.2, sent_at: new Date(OPEN).toISOString() }]);
  assert.deepEqual(file.prepare('SELECT name FROM sqlite_master WHERE type = ?').all('table').map((t) => t['name']), ['forecast_bets']);
});

test('a closed day refuses a bet, and an open one refuses the crowd', async () => {
  const { send, ask } = world();
  assert.equal((await send(good, CLOSED - 1)).status, 204);
  assert.equal((await ask(DAY, CLOSED - 1)).status, 409);
  assert.equal((await send(good, CLOSED)).status, 409);
  assert.equal((await ask(DAY, CLOSED)).status, 200);
  assert.equal((await send({ ...good, day: '2026-12-29' })).status, 409);
  assert.equal((await ask('2026-13-01')).status, 400);
  assert.equal((await ask('')).status, 400);
});

test('the crowd is the middle bet, and only from five bets up', async () => {
  const { send, ask } = world();
  // Four in Mumbai, five in Delhi with one wild bet, and six in Jodhpur, whose rain is not graded.
  for (const [n, temp] of [30, 31, 32, 33].entries()) await send({ ...good, city: 'mumbai', temp, device: device(n) });
  for (const [n, temp] of [21, 55, 20, 22, 21.4].entries()) await send({ ...good, temp, rain: n / 10, device: device(n) });
  for (const [n, temp] of [24, 25, 26, 27, 28, 29].entries()) await send({ ...good, city: 'jodhpur', temp, rain: null, device: device(n) });
  const crowd = await (await ask(DAY)).json() as Crowd;
  assert.deepEqual([crowd.v, crowd.day, crowd.n.length, crowd.temp.length, crowd.rain.length], [1, DAY, 30, 30, 30]);
  const of = (id: string) => [crowd.n[at(id)], crowd.temp[at(id)], crowd.rain[at(id)]];
  assert.deepEqual([of('mumbai'), of('delhi'), of('jodhpur'), of('goa')], [[4, null, null], [5, 21.4, 0.2], [6, 26.5, null], [0, null, null]]);
});

test('bets older than thirty days go when a new one comes', async () => {
  const { send, rows } = world(), DAYS = 86_400_000;
  await send({ ...good, day: '2026-11-27' }, OPEN - 31 * DAYS);
  await send({ ...good, day: '2026-11-28' }, OPEN - 30 * DAYS);
  await send(good);
  assert.deepEqual(rows().map((r) => r['day']), ['2026-11-28', DAY]);
});

test('a thousand random bodies get one of five answers, and only whole bets are kept', async () => {
  let seed = 7, sent = 0;
  const dice = () => { seed = (seed * 48271) % 2147483647; return seed / 2147483647; }, pick = <T>(from: readonly T[]): T => from[Math.floor(dice() * from.length)]!;
  const { send, rows, file } = world(() => (++sent) % 50 !== 0), seen = new Map<number, number>();
  const odd = [null, undefined, true, '', 'delhi', '21', -21, 56, 1e999, -0, [], {}, { v: 1 }, 'x'.repeat(1200), '2026-02-30', '__proto__', 'constructor', "'; DROP TABLE forecast_bets; --"] as const;
  for (let i = 0; i < 1000; i++) {
    const body: Record<string, unknown> = { ...good, day: pick([DAY, DAY, '2026-12-27', '2026-12-29']), city: pick(places).id, temp: dice() * 60 - 20, rain: pick([null, dice()]), device: device(Math.floor(dice() * 1e9)) };
    const kind = dice();
    if (kind < 0.5) body[pick(Object.keys(good))] = pick(odd);
    const answer = await send(kind > 0.9 ? new Uint8Array(Array.from({ length: Math.floor(dice() * 1500) }, () => Math.floor(dice() * 256))) : kind > 0.85 ? pick(['', '[]', 'null', '1', '{', '"bet"', '{"v":1}']) : body);
    assert.ok([204, 400, 409, 413, 429].includes(answer.status), `${answer.status} for ${JSON.stringify(body)}`);
    if (answer.status !== 204) assert.match((await answer.json() as { error: string }).error, /^[A-Z][^.]*\.( [A-Z][^.]*\.)?$/);
    seen.set(answer.status, (seen.get(answer.status) ?? 0) + 1);
  }
  assert.equal(seen.size, 5);
  const kept = rows();
  assert.equal(kept.length, seen.get(204));
  assert.deepEqual(file.prepare('PRAGMA table_info(forecast_bets)').all().map((c) => c['name']), ['day', 'city', 'device', 'temp', 'rain', 'sent_at']);
  for (const row of kept) {
    assert.ok(row['day'] === DAY && places.some((p) => p.id === row['city']) && (row['temp'] as number) >= -20 && (row['temp'] as number) <= 55);
    assert.ok(row['rain'] === null || ((row['rain'] as number) >= 0 && (row['rain'] as number) <= 1));
  }
});

test('a bet from another site, a wrong method and a long body are turned away', async () => {
  const { send } = world(), env = {} as Env;
  assert.equal((await send(good, OPEN, { origin: 'https://elsewhere.example' })).status, 403);
  assert.equal((await send('x'.repeat(1001))).status, 413);
  assert.equal((await bets(new Request(`${SITE}/api/forecast/bet`), env, OPEN)).status, 405);
  assert.equal((await bets(new Request(`${SITE}/api/forecast/crowd?day=${DAY}`, { method: 'DELETE' }), env, CLOSED)).status, 405);
});
