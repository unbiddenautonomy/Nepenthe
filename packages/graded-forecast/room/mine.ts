/** The visitor's own guesses for tomorrow, and how each one did once its evening was over. */
import { outcomeOf, tally, type Outcome } from '../core/bets.ts';
import { dayOf } from '../core/days.ts';
import type { City, Place, Today } from '../core/pack.ts';
import { GRADED } from './city.ts';
import { allBets } from './keep.ts';
import { byId, html } from './make.ts';
import { scores } from './scores.ts';
import { dayText, degrees, percent } from './words.ts';

export async function showMine(today: Today, places: readonly Place[], history: (id: string) => Promise<City>): Promise<void> {
  const bets = [...allBets()].sort((a, b) => b.day - a.day), lasted = today.last ? dayOf(today.last.day) : 0;
  byId('mine').hidden = !bets.length;
  if (!bets.length) return;
  const known = await Promise.all(bets.map(async (bet) => {
    const n = places.findIndex((p) => p.id === bet.city);
    return { bet, n, outcome: n < 0 || bet.day > lasted ? null as Outcome | null : await history(bet.city).then((city) => outcomeOf(city, bet.day), () => null) };
  }));
  const score = tally(known.flatMap(({ bet, outcome }) => (outcome && outcome.temp !== null ? [{ temp: bet.temp, outcome }] : [])));
  const line = ({ bet, n, outcome }: (typeof known)[number]) => {
    const crowd = bet.day === lasted ? today.last?.crowd : null, middle = crowd?.temp[n] ?? null, rain = bet.rain === null || !outcome || outcome.rain === null ? '' : ` You put rain at ${percent(bet.rain)}, and it ${outcome.rain ? 'rained' : 'stayed dry'}.`, read = outcome?.temp ?? null;
    return html('li', {}, html('b', {}, `${dayText(bet.day)}, ${places[n]?.name ?? bet.city}. `), read !== null ? `You said ${degrees(bet.temp, 1)} and the airport read ${degrees(read)}: off by ${degrees(Math.abs(bet.temp - read), 1)}. The AI model was off by ${degrees(outcome!.said.ai === null ? null : Math.abs(outcome!.said.ai - read), 1)}${middle === null ? '' : `, and the crowd of ${crowd!.n[n]} by ${degrees(Math.abs(middle - read), 1)}`}.${rain}${bet.day === lasted && today.last?.state === 'early' ? ' This is the early grade. The final one follows in two to four days.' : ''}`
      : bet.day <= lasted ? `You said ${degrees(bet.temp, 1)}. The airport sent no report for this hour, so nobody is graded.` : `You said ${degrees(bet.temp, 1)}. The result is here on ${dayText(bet.day + 1)}, from about ${GRADED}.`);
  };
  byId('mine-body').replaceChildren(html('ul', { class: 'bets' }, ...known.slice(0, 12).map(line)), ...(score ? [scores(score)] : []), html('p', { class: 'soft' }, 'This list is kept on your device only.'));
}
