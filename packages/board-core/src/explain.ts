/** Sentences about the search, filled in from its result. No language model is involved. */
import type { Position } from './game.ts';
import { MATE, type Branch, type Thought } from './search.ts';

const amount = (score: number, id: Position['id']) => { const n = Math.abs(score) / 100, [one, many] = id === 'chess' ? ['pawn', 'pawns'] : ['man', 'men']; return n < 0.15 ? `a fraction of a ${one}` : `${n.toFixed(1)} ${many}`; };
const isMate = (score: number) => Math.abs(score) > MATE - 500;

/** Who is ahead, for the side the score speaks for. */
export function standing(score: number, bot: string, you: string, id: Position['id']) {
  if (isMate(score)) { const n = Math.ceil((MATE - Math.abs(score)) / 2); return `${score > 0 ? bot : you} can ${id === 'chess' ? 'mate' : 'win'} in ${n}.`; }
  if (Math.abs(score) < 25) return 'Level.';
  return `${score > 0 ? bot : you} ${(score > 0 ? bot : you) === 'You' ? 'are' : 'is'} ahead by ${amount(score, id)}.`;
}
/** What the bot makes of your move. `pos` is the position before it, `before` its last thought, `after` its new one. */
export function remark(pos: Position, move: number, before: Thought | null, after: Thought | null) {
  const guess = before?.line[1], shift = before && after && !isMate(before.score) && !isMate(after.score) ? after.score - before.score : 0;
  const first = guess === undefined || !pos.legal().includes(guess) ? '' : guess === move ? 'It expected that.' : `It expected you to ${pos.idea(guess)}.`;
  const second = after && isMate(after.score) && !(before && isMate(before.score)) ? (after.score > 0 ? ' It has found a forced win.' : ' It sees that it is lost.')
    : shift >= 80 ? ` It likes its side more now, by ${amount(shift, pos.id)}.` : shift <= -80 ? ` It likes its side less now, by ${amount(shift, pos.id)}.` : '';
  return (first + second).trim();
}
/** Why the search did not follow a first move further. `pos` is the position after that move. */
export function verdict(pos: Position, b: Branch): string {
  if (b.why === 'skipped') return 'Dropped early. It fails even if the other side passes.';
  if (b.bound === 'exact') return '';
  const last = b.replies.at(-1), answer = last && pos.legal().includes(last.move) ? pos.notation(last.move) : '';
  if (!answer) return 'Not followed. It had met this position before.';
  return b.unseen ? `Dropped after ${answer}. ${b.unseen} other ${b.unseen === 1 ? 'reply' : 'replies'} not looked at.` : `${answer} is a good enough answer.`;
}
