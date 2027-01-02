/**
 * Whether each outside cause moves the companies it says it moves. Usage: node scripts/check-cues.ts [--check]
 * It reads daily closes off a chart, as a player would, and fits each company's moves to those of all seven causes at once.
 */
import { shift } from '../src/calendar.ts';
import { COMPANIES, CUES, LEVELS_ON, type CueId } from '../src/rulebook.ts';
import { openHistory } from '../src/world/history.ts';
import { mean, onEveryCore, report } from './workers.ts';

const SESSIONS = 500, SEEDS = ['cues 1', 'cues 2', 'cues 3', 'cues 4'];
const spread = (x: number[]) => { const m = mean(x); return Math.sqrt(mean(x.map((v) => (v - m) ** 2))); };

/** What each cause's card tells a player: who it lifts and who it weighs on. Everyone stands for the average of all fifty. */
const EVERYONE = COMPANIES.map((c) => c.id), of = (...industries: string[]) => COMPANIES.filter((c) => industries.includes(c.industry)).map((c) => c.id);
const CLAIMS: readonly { readonly cue: CueId; readonly who: string; readonly ids: readonly string[]; readonly way: 1 | -1 }[] = [
  { cue: 'us', who: 'the whole market', ids: EVERYONE, way: 1 }, { cue: 'us', who: 'IT', ids: of('Information Technology'), way: 1 },
  { cue: 'crude', who: 'the oil producer', ids: ['ONGC'], way: 1 }, { cue: 'crude', who: 'the airline and the paint maker', ids: ['INDIGO', 'ASIANPAINT'], way: -1 },
  { cue: 'rupee', who: 'IT', ids: of('Information Technology'), way: 1 }, { cue: 'rupee', who: 'the drug exporters', ids: ['SUNPHARMA', 'DRREDDY', 'CIPLA'], way: 1 },
  { cue: 'rates', who: 'banks and lenders', ids: of('Financial Services'), way: -1 }, { cue: 'rates', who: 'carmakers', ids: of('Automobile and Auto Components'), way: -1 },
  { cue: 'metals', who: 'steel and aluminium', ids: ['TATASTEEL', 'JSWSTEEL', 'HINDALCO'], way: 1 },
  { cue: 'rural', who: 'daily goods', ids: of('Fast Moving Consumer Goods'), way: 1 }, { cue: 'rural', who: 'two-wheelers and tractors', ids: ['M&M', 'BAJAJ-AUTO', 'EICHERMOT'], way: 1 },
  { cue: 'flows', who: 'the heaviest names', ids: ['HDFCBANK', 'ICICIBANK', 'RELIANCE'], way: 1 },
];

/** Solves for the weights that fit `y` best, and how sure each one is. */
function fit(x: number[][], y: number[]): { weight: number; sure: number }[] {
  const n = x.length, rows = x.map((a, i) => [...x.map((b) => mean(a.map((v, t) => v * b[t]!))), ...x.map((_, j) => (i === j ? 1 : 0)), mean(a.map((v, t) => v * y[t]!))]);
  for (let i = 0; i < n; i++) { const by = rows[i]![i]!; rows[i] = rows[i]!.map((v) => v / by); for (let j = 0; j < n; j++) if (j !== i) { const f = rows[j]![i]!; rows[j] = rows[j]!.map((v, k) => v - f * rows[i]![k]!); } }
  const weights = rows.map((r) => r.at(-1)!), left = mean(y.map((v, t) => (v - weights.reduce((s, w, i) => s + w * x[i]![t]!, 0)) ** 2));
  return weights.map((weight, i) => ({ weight, sure: 1.96 * Math.sqrt(left * rows[i]![n + i]! / y.length) }));
}

const found = await onEveryCore(import.meta.url, SEEDS.length, (n) => {
  const history = openHistory(SEEDS[n]!, shift(LEVELS_ON, 760));
  const level = (x: number[]) => { const m = mean(x), s = spread(x); return x.map((v) => (v - m) / s); }, steps = (x: number[], plain: boolean) => x.slice(1).map((v, i) => (plain ? v - x[i]! : Math.log(v / x[i]!)));
  // A flow is what was bought on the day itself. The others are levels, so what counts is how far they moved.
  const causes = CUES.map(({ id }) => { const closes = history.cue(id, SESSIONS + 1).map((c) => c.close); return level(id === 'flows' ? closes.slice(1) : steps(closes, id === 'rural')); });
  const moves = new Map(COMPANIES.map(({ id }) => [id, level(steps(history.days(id, SESSIONS + 1).map((b) => b.close), false))]));
  return CLAIMS.map(({ cue, ids }) => { const y = causes[0]!.map((_, t) => mean(ids.map((id) => moves.get(id)![t]!))); return fit(causes, level(y))[CUES.findIndex((c) => c.id === cue)]!; });
});

const { want, done } = report();
console.log(`${SESSIONS} sessions in each of ${SEEDS.length} worlds. A weight is how far they go, against their usual day, for one usual day of the cause with the other six held still\n`);
CLAIMS.forEach(({ cue, who, way }, i) => {
  const worlds = found.map((f) => f[i]!), weight = mean(worlds.map((w) => w.weight)), sure = mean(worlds.map((w) => w.sure));
  want(`${CUES.find((c) => c.id === cue)!.name} ${way > 0 ? 'lifts' : 'weighs on'} ${who}`, worlds.every((w) => way * w.weight > w.sure), `${weight > 0 ? '+' : ''}${weight.toFixed(2)}, give or take ${sure.toFixed(2)} in one world`);
});
done();
