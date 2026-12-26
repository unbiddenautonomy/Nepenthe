/** Five saved series that the studies are checked on, from the simulated market itself: slow and quick, cheap and dear. Prints them as JSON for `make.py`. */
import { openHistory } from '@nepenthe/market-core';

const DATE = '2026-12-24', BARS = 700, past = openHistory('reference', DATE);
const minutes = (id: string, every: number) => {
  const all = past.minutes(id, 30), out: { date: string; tick: number; open: number; high: number; low: number; close: number; volume: number }[] = [];
  for (const b of all) {
    const tick = b.tick - (b.tick - 900) % (every * 60), last = out.at(-1);
    if (last?.date === b.date && last.tick === tick) { last.high = Math.max(last.high, b.high); last.low = Math.min(last.low, b.low); last.close = b.close; last.volume += b.volume; } else out.push({ ...b, tick });
  }
  return out;
};
const series = { 'RELIANCE 1m': minutes('RELIANCE', 1), 'TATASTEEL 5m': minutes('TATASTEEL', 5), 'MARUTI 15m': minutes('MARUTI', 15), 'BEL 1m': minutes('BEL', 1), 'TITAN 1d': past.days('TITAN', 500) };
// The exchange opens its books at 09:00, which is tick 0 of a day.
console.log(JSON.stringify(Object.fromEntries(Object.entries(series).map(([name, bars]) => [name, bars.slice(-BARS).map((b) => [Date.parse(b.date) / 1000 + (name.endsWith('d') ? 0 : 9 * 3600 + b.tick), b.open / 100, b.high / 100, b.low / 100, b.close / 100, b.volume])]))));
