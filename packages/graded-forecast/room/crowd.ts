/** The crowd. A guess made before its forecast was seen goes to the site with a random number and nothing else, and joins the others there. */
import type { Bet } from '../core/bets.ts';
import { openDay, textOf } from '../core/days.ts';
import type { Topic } from '../core/explain.ts';
import type { League } from '../core/pack.ts';
import { allBets, device, sentBet } from './keep.ts';
import { degrees, num } from './words.ts';

/** What leaves the device. */
const parcel = (b: Bet) => ({ v: 1, day: textOf(b.day), city: b.city, temp: b.temp, rain: b.rain, device: device() });

/** Sends what is still open and was never answered. A guess that met no network goes with the next visit of the same day. */
export async function sendBets(now: number): Promise<void> {
  for (const bet of allBets()) {
    if (bet.saw || bet.sent || bet.day !== openDay(now)) continue;
    const answer = await fetch('/api/forecast/bet', { method: 'POST', keepalive: true, headers: { 'content-type': 'application/json' }, body: JSON.stringify(parcel(bet)) }).catch(() => null);
    // Sending it again helps only when nobody answered, or when the site was too busy.
    if (answer && (answer.ok || answer.status === 400 || answer.status === 409)) sentBet(bet);
  }
}

const ALSO = { temperature: [['team', 'our best model'], ['ai', 'ECMWF’s AI model'], ['physics', 'its physics model']], rain: [['trees', 'our trees'], ['ensemble', 'ECMWF’s 50 runs']] } as const;
/** How the crowd has done, against the others on the same city-days. */
export function crowdSays(grades: League, topic: Topic): string {
  const got = grades.crowd?.[topic], warm = topic === 'temperature', order: readonly string[] = warm ? grades.temperature.live.airport.forecasters : grades.rain.live.forecasters;
  const start = 'Visitors are a forecaster too: the crowd. It says what the middle guess says, wherever a city has at least five for a day.';
  if (!got?.average) return `${start} That has not happened yet.`;
  const { average, n } = got, reads = (x: number | undefined) => (warm ? degrees(x, 2) : num(x, 3)), others = ALSO[topic].map(([who, name]) => `${name} by ${reads(average[order.indexOf(who)])}`);
  return `${start} ${n === 1 ? 'The one time that happened' : `The ${n.toLocaleString('en-GB')} times that happened`}, it missed by ${reads(average.at(-1))}, ${others.slice(0, -1).join(', ')} and ${others.at(-1)}.`;
}
