import type { Figure, Headline as Printed } from '@nepenthe/market-core';
import type { Source } from '../contract/feed.ts';

/**
 * The words of the simulated wire. The market decides what is printed, about whom and whether it is true, and never reads these.
 * All of it is business news: nothing about fraud, crime, safety or health, no person, no brokerage, and no figure in rupees.
 * A name in braces is a company's id or a sector, and whoever shows it writes it as the feed says.
 */
interface Matter { filing: string; wire: string; talk: string; grows: string; confirms: string; denies: string }
const GOOD: readonly Matter[] = [
  { filing: '{X} raises its growth outlook for the year.', wire: '{X} is about to raise its growth outlook, sources say.', talk: 'Hearing {X} will guide higher.', grows: '{X} tells analysts that demand has held up since the quarter ended.', confirms: '{X} confirms the higher outlook.', denies: '{X} says its outlook has not changed.' },
  { filing: 'The board of {X} will meet to consider buying back shares.', wire: '{X} is weighing a share buyback, sources say.', talk: 'Buyback chatter in {X} again. Louder this time.', grows: 'The {X} buyback could open this quarter, traders hear.', confirms: '{X} confirms that its board will vote on a buyback.', denies: '{X} says no buyback is under discussion.' },
  { filing: '{X} wins a contract that runs for several years, its largest this year.', wire: '{X} is close to a large contract overseas, sources say.', talk: '{X} has the big overseas contract. Not signed yet.', grows: 'The {X} contract may take in a second region, the wire hears.', confirms: '{X} signs the overseas contract.', denies: '{X} says the overseas contract has gone to another bidder.' },
  { filing: 'A long-term fund raises its holding in {X}.', wire: 'An overseas fund is building a stake in {X}, sources say.', talk: 'Someone large has been buying {X} all week.', grows: 'The fund buying {X} is said to want a bigger stake.', confirms: '{X} confirms that an overseas fund has raised its stake.', denies: '{X} says no large holder has come in.' },
  { filing: '{X} brings its expansion forward by two quarters.', wire: '{X} may bring its expansion forward, people close to the plan say.', talk: 'The {X} expansion is running early, I am told.', grows: '{X} has begun hiring for the expansion, the wire hears.', confirms: '{X} says its expansion will start two quarters early.', denies: '{X} says its expansion keeps to the old timetable.' },
  { filing: '{X} signs a partnership with a global group.', wire: '{X} is in talks with a global group about a partnership.', talk: '{X} and a big foreign name. The talks are serious.', grows: 'The {X} partnership talks have moved on to terms, sources say.', confirms: '{X} and its global partner have signed.', denies: '{X} says it is not in partnership talks.' },
];
const BAD: readonly Matter[] = [
  { filing: '{X} trims its growth outlook for the year.', wire: '{X} is likely to trim its growth outlook, sources say.', talk: 'Hearing {X} will guide lower. Quietly.', grows: '{X} tells analysts that orders slowed last month.', confirms: '{X} confirms the lower outlook.', denies: '{X} stands by its outlook for the year.' },
  { filing: '{X} plans to raise money by selling new shares.', wire: '{X} is sounding out funds about a sale of new shares.', talk: 'New shares coming in {X}, and at a discount.', grows: 'The {X} share sale may be larger than first thought, sources say.', confirms: '{X} confirms a sale of new shares.', denies: '{X} says it has no plan to sell new shares.' },
  { filing: '{X} says a large customer will not renew its contract.', wire: '{X} may lose one of its largest customers, sources say.', talk: '{X} has lost the big account. Nobody there will say so.', grows: 'A second customer of {X} is reviewing its contract, the wire hears.', confirms: '{X} confirms that a large customer is leaving.', denies: '{X} says its largest customers have all renewed.' },
  { filing: 'An early investor cuts its holding in {X}.', wire: 'An early investor in {X} is looking to sell, sources say.', talk: 'Big seller in {X}, with more to go.', grows: 'The investor selling {X} is said to want out by the month’s end.', confirms: '{X} confirms that an early investor has sold.', denies: 'The early investor in {X} says it is keeping its shares.' },
  { filing: '{X} puts its expansion back by two quarters.', wire: '{X} may put its expansion back, people close to the plan say.', talk: 'The {X} expansion is slipping. Two quarters, maybe three.', grows: 'Suppliers to {X} have been told to wait, the wire hears.', confirms: '{X} says its expansion will start two quarters late.', denies: '{X} says its expansion is on time.' },
  { filing: '{X} says competition has narrowed its margins.', wire: '{X} is feeling pressure on its margins from new rivals, sources say.', talk: '{X} margins are getting squeezed. Watch the next numbers.', grows: 'Rivals of {X} are offering customers better terms, the wire hears.', confirms: '{X} says its margins will narrow this quarter.', denies: '{X} says its margins are holding.' },
];
/** News that moves nothing. */
const IDLE: readonly string[] = ['{X} will speak at an investor conference next week.', '{X} moves the date of its annual meeting.', '{X} publishes its latest shareholding pattern.', '{X} will hold its analyst day in the spring.', '{X} updates its investor handbook.', '{X} opens its books for the quarterly review of index weights.'];

const went = (n: number): string => (n === 0 ? 'unchanged' : `${n > 0 ? 'up' : 'down'} ${Math.abs(n).toFixed(1)}%`);
/** What the calendar's own lines say. Each tells a number beside the one that was expected. */
const TOLD: Record<'result' | 'policy' | 'budget' | 'sales' | 'outside', (figure: (what: Figure['what']) => Figure, industries: NonNullable<Printed['industries']>) => string> = {
  result: (f) => { const g = f('growth'), m = f('margin'); return `{X} results: profit ${went(g.actual)}, ${went(g.expected)} expected. Margin ${m.actual.toFixed(1)}%, against ${m.expected.toFixed(1)}%.`; },
  policy: (f) => {
    const { expected, actual } = f('rate'), does = actual === 0 ? 'keeps its rate' : `${actual > 0 ? 'raises' : 'cuts'} its rate by ${Math.abs(actual).toFixed(2)} points`;
    return expected === actual ? `The central bank ${does}, as expected.` : `The central bank ${does}, though ${expected === 0 ? 'no change' : `a ${expected > 0 ? 'rise' : 'cut'} of ${Math.abs(expected).toFixed(2)} points`} was expected.`;
  },
  budget: (f, industries) => {
    const s = f('spending'), d = f('deficit'), all = (way: 1 | -1) => industries.filter((i) => i.way === way).map((i) => `{${i.name}}`).join(' and '), good = all(1), bad = all(-1);
    return `The budget: building ${went(s.actual)}, ${went(s.expected)} expected. Deficit ${d.actual.toFixed(1)}%, against ${d.expected.toFixed(1)}%.${good || bad ? ` It ${good ? `helps ${good}` : ''}${good && bad ? ' and ' : ''}${bad ? `costs ${bad}` : ''}.` : ''}`;
  },
  sales: (f) => { const s = f('sales'); return `Sales of cars, tractors and two-wheelers: ${went(s.actual)} last month, ${went(s.expected)} expected.`; },
  outside: (f) => {
    const crude = f('crude'), rupee = f('rupee'), metals = f('metals'), by = (x: Figure) => `${Math.abs(x.actual).toFixed(1)}%`;
    if (crude) return crude.actual > 0 ? `Crude oil jumps ${by(crude)} as producers agree to pump less.` : `Crude oil drops ${by(crude)} as producers agree to pump more.`;
    if (rupee) return rupee.actual > 0 ? `The rupee loses ${by(rupee)} to the dollar within minutes.` : `The rupee gains ${by(rupee)} on the dollar within minutes.`;
    if (metals) return metals.actual > 0 ? `Metal prices jump ${by(metals)} on a rush of orders from abroad.` : `Metal prices drop ${by(metals)} as orders from abroad dry up.`;
    return 'Selling runs through the whole market, and nobody can say what began it.';
  },
};

const FROM: Record<Printed['source'], Source> = { notices: 'filing', wire: 'wire', talk: 'talk', mill: 'talk', visitor: 'talk' };
export const sourceOf = (h: Pick<Printed, 'source'>): Source => FROM[h.source];

/** What a line says. Lines of one story speak of one matter, and `turn` is the day's own, so that two days do not begin alike. */
export function wordsOf(h: Printed, turn: number): string {
  const from = sourceOf(h), about = (text: string) => text.replaceAll('{X}', h.ticker === '*' ? 'The market' : `{${h.ticker}}`), pick = <T>(all: readonly T[]): T => all[((h.story ?? h.id) * 5 + turn) % all.length]!;
  if ((h.figures || h.kind === 'outside') && h.kind in TOLD) return about(TOLD[h.kind as keyof typeof TOLD]((what) => h.figures?.find((f) => f.what === what) as Figure, h.industries ?? []));
  if (h.kind === 'neutral' || h.score === 0) return about(pick(IDLE));
  // A denial of good news is bad news, and is still about the good news.
  const matter = pick(h.score > 0 === (h.kind !== 'deny') ? GOOD : BAD);
  return about(h.kind === 'confirm' ? matter.confirms : h.kind === 'deny' ? matter.denies : h.kind === 'development' ? matter.grows : matter[from]);
}
/** Every line the wire can print, for the tests that keep it to business. */
export const ALL_WORDS: readonly string[] = [...IDLE, ...[[12.4, 9, 18.2, 17.5], [-4.1, 3, 11, 12.6], [0, -2, 8, 8]].map(([a, e, m, k]) => TOLD.result((what) => (what === 'growth' ? { what, expected: e!, actual: a! } : { what, expected: k!, actual: m! }), [])),
  ...[[0, 0], [0, -0.25], [-0.25, 0], [0.25, 0.25]].map(([expected, actual]) => TOLD.policy((what) => ({ what, expected: expected!, actual: actual! }), [])), TOLD.budget((what) => ({ what, expected: 4.4, actual: 4.5 }), [{ name: 'Power', way: 1 }, { name: 'Construction', way: -1 }]), TOLD.sales((what) => ({ what, expected: 5, actual: 7.3 }), []), ...(['crude', 'rupee', 'metals'] as const).flatMap((one) => [4.2, -4.2].map((actual) => TOLD.outside((what) => (what === one ? { what, expected: 0, actual } : undefined) as unknown as Figure, []))), TOLD.outside(() => undefined as unknown as Figure, []),
  ...[...GOOD, ...BAD].flatMap((m) => Object.values(m) as string[])];
