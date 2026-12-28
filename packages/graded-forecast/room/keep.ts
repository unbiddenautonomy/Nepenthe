/** What the visitor's own device remembers: the bets, which forecasts were opened before betting, and the random number that goes with a bet to the crowd. */
import { placed, readBets, type Bet } from '../core/bets.ts';

const BETS = 'graded-forecast:bets', SEEN = 'graded-forecast:seen', DEVICE = 'graded-forecast:device';
const get = (key: string): string | null => { try { return localStorage.getItem(key); } catch { return null; } };
const set = (key: string, text: string): void => { try { localStorage.setItem(key, text); } catch { /* storage is off, and the visit goes on without it */ } };

let bets = readBets(get(BETS));
export const allBets = (): readonly Bet[] => bets;
export const betOn = (day: number, city: string): Bet | undefined => bets.find((b) => b.day === day && b.city === city);
export function keepBet(bet: Bet): void { bets = placed(bets, bet); set(BETS, JSON.stringify(bets)); }
export function sentBet(bet: Bet): void { bets = bets.map((b) => (b === bet ? { ...b, sent: true } : b)); set(BETS, JSON.stringify(bets)); }

let number = get(DEVICE) ?? '';
/** Made when the first bet is sent. It says nothing about the visitor, and only keeps one device from betting twice on a day. */
export function device(): string {
  if (!/^[0-9a-f]{32}$/.test(number)) { number = [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, '0')).join(''); set(DEVICE, number); }
  return number;
}

/** The cities whose forecast for a day has been on screen. `*` stands for all of them, which the map shows at once. */
let seen: { day: number; cities: string[] } = { day: 0, cities: [] };
try { const was = JSON.parse(get(SEEN) ?? 'null') as typeof seen | null; if (was && Number.isInteger(was.day) && Array.isArray(was.cities)) seen = was; } catch { /* not ours */ }
export const hasSeen = (day: number, city: string): boolean => seen.day === day && (seen.cities.includes(city) || seen.cities.includes('*'));
export function sawForecast(day: number, city: string): void {
  if (hasSeen(day, city)) return;
  seen = { day, cities: [...(seen.day === day ? seen.cities : []), city] };
  set(SEEN, JSON.stringify(seen));
}
