/**
 * What moved a forecast. SHAP values share out the difference between a forecast and the trees' average answer among the
 * inputs, and here they are exact. The method is TreeSHAP, by Lundberg and others (Nature Machine Intelligence, 2020).
 *
 * For each input the question is what the trees would say without it, for every set of the other inputs that could be known.
 * One walk down each tree answers for all the sets at once. It carries the inputs asked about so far, and how much each size
 * of set counts.
 */
import { next, type Forest, type Tree } from './trees.ts';

interface Asked {
  input: number;
  /** Of the forecasts learned from, the share that goes this way. It stands in for an input that is not known. */
  share: number;
  /** 1 if this forecast goes this way itself, and 0 if not. */
  own: number;
  /** How much the sets with this many known inputs count. */
  weight: number;
}

/** Adds an input to the path, and counts it into sets of every size. */
function add(path: readonly Asked[], input: number, share: number, own: number): Asked[] {
  const out = [...path.map((p) => ({ ...p })), { input, share, own, weight: path.length ? 0 : 1 }], last = path.length;
  for (let i = last - 1; i >= 0; i--) {
    out[i + 1]!.weight += (own * out[i]!.weight * (i + 1)) / (last + 1);
    out[i]!.weight *= (share * (last - i)) / (last + 1);
  }
  return out;
}

/** The weights as they would be had the input at `gone` never been asked about. */
function without(path: readonly Asked[], gone: number): number[] {
  const last = path.length - 1, { share, own } = path[gone]!, out: number[] = [];
  let carried = path[last]!.weight;
  for (let i = last - 1; i >= 0; i--) {
    if (own) {
      out[i] = (carried * (last + 1)) / ((i + 1) * own);
      carried = path[i]!.weight - (out[i]! * share * (last - i)) / (last + 1);
    } else out[i] = (path[i]!.weight * (last + 1)) / (share * (last - i));
  }
  return out;
}

function walk(tree: Tree, told: readonly number[], moved: number[], at: number, path: readonly Asked[]): void {
  if (at < 0) {
    const says = tree[5][-at - 1]! / 1e6;
    for (let i = 1; i < path.length; i++) moved[path[i]!.input]! += without(path, i).reduce((a, b) => a + b, 0) * (path[i]!.own - path[i]!.share) * says;
    return;
  }
  const [input, , left, right, , , atFork, atEnd] = tree, mine = input[at]!, hot = next(tree, at, told), before = path.findIndex((p, i) => i > 0 && p.input === mine);
  let rest = path, share = 1, own = 1;
  if (before > 0) {
    // The tree has asked about this input higher up. Both questions count as one.
    ({ share, own } = path[before]!);
    const weights = without(path, before);
    rest = path.filter((_, i) => i !== before).map((p, i) => ({ ...p, weight: weights[i]! }));
  }
  for (const to of [left[at]!, right[at]!]) {
    const came = to < 0 ? atEnd[-to - 1]! : atFork[to]!;
    walk(tree, told, moved, to, add(rest, mine, (share * came) / atFork[at]!, to === hot ? own : 0));
  }
}

/** By how much each input moved this forecast from the average: degrees for temperature, log-odds for rain. */
export function shap(forest: Forest, told: readonly number[]): number[] {
  const moved = forest.inputs.map(() => 0);
  for (const tree of forest.trees) if (tree[0].length) walk(tree, told, moved, 0, add([], -1, 1, 1));
  return moved;
}

/** The trees' average answer over all that they learned from. It and the SHAP values add up to the forecast. */
export const base = (forest: Forest): number => forest.trees.reduce((sum, [, , , , , ends, , counts]) => {
  const all = counts.reduce((a, b) => a + b, 0);
  return sum + (all ? ends.reduce((a, says, i) => a + says * counts[i]!, 0) / all : ends[0]!) / 1e6;
}, 0);
