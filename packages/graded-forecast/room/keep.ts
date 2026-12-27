/** What the visitor's own device remembers: the bets, and which forecasts were opened before betting. Nothing is sent. */
import { placed, readBets, type Bet } from '../core/bets.ts';

const BETS = 'graded-forecast:bets', SEEN = 'graded-forecast:seen';
const get = (key: string): string | null => { try { return localStorage.getItem(key); } catch { return null; } };
const set = (key: string, text: string): void => { try { localStorage.setItem(key, text); } catch { /* storage is off, and the visit goes on without it */ } };

let bets = readBets(get(BETS));
export const allBets = (): readonly Bet[] => bets;
export const betOn = (day: number, city: string): Bet | undefined => bets.find((b) => b.day === day && b.city === city);
export function keepBet(bet: Bet): void { bets = placed(bets, bet); set(BETS, JSON.stringify(bets)); }

/** The cities whose forecast for a day has been on screen. `*` stands for all of them, which the map shows at once. */
let seen: { day: number; cities: string[] } = { day: 0, cities: [] };
try { const was = JSON.parse(get(SEEN) ?? 'null') as typeof seen | null; if (was && Number.isInteger(was.day) && Array.isArray(was.cities)) seen = was; } catch { /* not ours */ }
export const hasSeen = (day: number, city: string): boolean => seen.day === day && (seen.cities.includes(city) || seen.cities.includes('*'));
export function sawForecast(day: number, city: string): void {
  if (hasSeen(day, city)) return;
  seen = { day, cities: [...(seen.day === day ? seen.cities : []), city] };
  set(SEEN, JSON.stringify(seen));
}
