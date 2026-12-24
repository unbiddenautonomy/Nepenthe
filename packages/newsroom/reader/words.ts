import { namedRoom, plain } from './rooms.ts';
import type { Verdict } from './verdict.ts';

/** The word-list reader: no download, works from the first second, and the baseline the model has to beat. */
const GOOD = `win wins won winning winner award awards best better great good excellent brilliant amazing superb perfect wonderful lovely beautiful
 triumph success successful record records popular packed full sold sells booming boom thrives thriving profit profits gain gains rise rises soar soars up
 happy love loved loves delight delighted joy thrilled proud praise praised cheers cheer celebrate celebrates applause favourite famous
 fixed fixes repaired repairs restored reopens recovers recovery saved saves rescued safe passes passed granted approved extended expands expand upgrade
 upgraded improves improved faster fastest cheaper free star gold champion hit queue licence demand confirmed finally generous welcome strong clean beats booked doubles doubled glowing healthy flawless spotless incredible
 friendliest rave ovation stunning clever comeback bonus trophy trophies thanks smiles unbeaten`;
const BAD = `closed closes close closing closure shut shuts fails failed failure fail fire fires flood floods flooded flooding leak leaks leaking broken breaks broke
 crash crashes crashed lost loses lose losing loss losses debt debts fined fine banned ban cancelled cancels cancel delayed delays late empty worst worse bad
 terrible awful horrible dreadful disaster disappointing sad angry hate hates furious rude dirty filthy cold stolen theft thieves burgled robbed hurt injured
 injury danger dangerous unsafe accident quits quit resigns walks sacked strike sued fight complaints complaint warning warned poor weak falls fell drops
 collapse collapses collapsed down slump trouble problem ruined ruins damage damaged damp mould rats mice smoke smells poisoning evicted eviction overdue
 dead dies missing stuck suspended refund refunds boycott crisis fears flop scandal cheating cheated dropped freezing refuses blamed unpaid illegal abandoned chaos miserable burst
 embarrassing slow argument damp wrong destroyed condemned jammed collision`;
const FLIPS = new Set('not no never nobody nothing without none hardly denies deny denied didnt doesnt dont isnt wasnt wont cant cannot neither'.split(' '));

const words = (text: string): string[] => text.split(/\s+/).filter(Boolean);
const worth = new Map<string, number>([...words(GOOD).map((w): [string, number] => [w, 1]), ...words(BAD).map((w): [string, number] => [w, -1])]);
export const WORD_COUNT = worth.size;

export function readWords(text: string): Verdict {
  const line = words(plain(text));
  let good = 0, bad = 0;
  line.forEach((w, i) => {
    let value = worth.get(w) ?? 0;
    if (!value) return;
    if (line.slice(Math.max(0, i - 3), i).some((x) => FLIPS.has(x))) value = -value;
    if (value > 0) good++; else bad++;
  });
  const net = good - bad, clear = good === 0 || bad === 0, ticker = namedRoom(text);
  if (good + bad === 0) return { ticker, score: 0, confidence: 50 };
  if (net === 0) return { ticker, score: 0, confidence: 10 };
  const strength = Math.min(3, Math.abs(net));
  return { ticker, score: Math.sign(net) * (40 + 20 * strength - (clear ? 0 : 20)), confidence: 35 + 20 * strength - (clear ? 0 : 20) };
}
