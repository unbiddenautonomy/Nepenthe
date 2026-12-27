import type { Kind, Told } from '@nepenthe/market-core/xray';
import type { Time } from '../contract/feed.ts';
import { KINDS, type Answer, type Other, type Question } from '../contract/xray.ts';
import { count } from './words.ts';

/** What the questions before an X-ray are made from. `names` begins with the one that mattered most. */
export interface Facts {
  names: readonly string[];
  /** What was printed in the session or went round in it, the oldest first. */
  told: readonly Told[];
  /** Shares each kind of trader bought in the session, less those they sold. */
  net(id: string): Record<Kind, number>;
  /** What a name ended at, what it was worth then, and what it was worth when the session began. */
  ends(id: string): { px: number; worth: number; was: number };
  at(tick: number): Time;
  /** The words of a line. */
  says(id: number): string | undefined;
}
type Guess = Question & Answer;

/** A price within this share of a share's worth is close to it, and a worth that moved less has hardly moved. */
const CLOSE = 0.001, FLAT = 0.002, ASKED = 3;
const OTHERS: readonly Other[] = ['maker', 'regular', 'early', 'value', 'trend'];
const hour = (time: Time): string => new Date(time * 1000).toISOString().slice(11, 16);
const share = (n: number): string => `${(Math.abs(n) * 100).toFixed(2)}%`;

/** Three things to guess about a session, each with an answer that only the market knows. The best ones a session has come first. */
export function guesses(f: Facts): Guess[] {
  const all: Guess[] = [], add = (id: string, asks: string, options: string[], right: number, because: string) => { all.push({ id, asks, options, right, because }); };
  const [front] = f.names, printed = f.told.filter((l) => !l.quiet && l.true !== undefined && f.names.includes(l.ticker)), settled = new Set(f.told.flatMap((l) => ((l.kind === 'confirm' || l.kind === 'deny') && l.story !== undefined ? [l.story] : [])));

  // Whether a line that nobody has settled is so is what every trader goes home wondering.
  const open = printed.findLast((l) => l.source !== 'notices' && !(l.story !== undefined && settled.has(l.story)));
  if (open) add('true', `At ${hour(f.at(open.tick))} ${open.source === 'wire' ? 'the newswire' : 'talk'} said: “${f.says(open.id) ?? `a story about {${open.ticker}}`}” Was it true?`, ['It was true', 'It was made up'], open.true ? 0 : 1,
    open.true ? `It was true, and moved what {${open.ticker}} was worth by ${share(open.moves)}.` : `Nothing was behind it, so {${open.ticker}} was worth what it was before.`);

  const first = printed.find((l) => l !== open);
  if (first) add('early', `Did anybody trade {${first.ticker}} ahead of the ${hour(f.at(first.tick))} headline?`, ['Somebody knew', 'Nobody did'], first.early ? 0 : 1,
    first.early ? `Somebody ${first.way === 1 ? 'bought' : 'sold'} ${count(first.early.qty)} from ${hour(f.at(first.early.from))} on, before it printed.` : 'Nobody traded on it before it printed.');

  if (front !== undefined) {
    const net = f.net(front), most = OTHERS.reduce((a, k) => (Math.abs(net[k]) > Math.abs(net[a]) ? k : a), 'maker' as Other), sold = net[most] < 0, options = [...OTHERS].sort((a, b) => Math.abs(net[b]) - Math.abs(net[a])).slice(0, 4).sort((a, b) => OTHERS.indexOf(a) - OTHERS.indexOf(b));
    if (net[most]) add('large', `Who was the large ${sold ? 'seller' : 'buyer'} of {${front}}?`, options.map((k) => KINDS[k].name), options.indexOf(most), `${KINDS[most].name} ${sold ? 'sold' : 'bought'} ${count(Math.abs(net[most]))} more than they ${sold ? 'bought' : 'sold'}.`);
  }
  if (front !== undefined) {
    const { px, worth, was } = f.ends(front), gap = px / worth - 1, moved = worth / was - 1;
    add('worth', `What did the session do to what {${front}} was worth?`, ['It rose', 'It hardly moved', 'It fell'], moved > FLAT ? 0 : moved < -FLAT ? 2 : 1, `Its worth went ${moved >= 0 ? 'up' : 'down'} by ${share(moved)}.`);
    add('dear', `Where did {${front}} end, against what it was worth?`, ['Above it', 'Close to it', 'Below it'], gap > CLOSE ? 0 : gap < -CLOSE ? 2 : 1, `It ended ${share(gap)} ${gap >= 0 ? 'above' : 'below'} its worth.`);
  }
  return all.slice(0, ASKED);
}
