/** What counts as success, how much of the way has been covered, and what happens when somebody moves a thing by hand. */
import { pcg, stream } from './rng.ts';
import { disc, gap, RADIUS, shapeOf, shapesOn, SPOON, spoonAt, wallGap, type Placed } from './shapes.ts';
import { SPEC } from './spec.ts';
import { AT, PART, present, put, type Body, type World } from './world.ts';

const length = (x: number, y: number) => Math.sqrt(x * x + y * y);

export interface Far { thali: number; spoon: number; bowlEnd: number; tailEnd: number }
/** How far each object is from its outline. For the spoon it is the average of its two ends, which its place and its direction both move. */
export function distances(w: World): Far {
  const t = AT.thali, s = AT.spoon, g = AT.spoonGoal, h = SPOON.end;
  const thali = length(w[t + 1]! - w[AT.thaliGoal]!, w[t + 2]! - w[AT.thaliGoal + 1]!);
  if (w[s] !== 1) return { thali, spoon: 0, bowlEnd: 0, tailEnd: 0 };
  const dx = w[s + 1]! - w[g]!, dy = w[s + 2]! - w[g + 1]!, dc = h * (w[s + 3]! - w[g + 2]!), ds = h * (w[s + 4]! - w[g + 3]!);
  const bowlEnd = length(dx + dc, dy + ds), tailEnd = length(dx - dc, dy - ds);
  return { thali, spoon: (bowlEnd + tailEnd) / 2, bowlEnd, tailEnd };
}

export const thaliDone = (w: World): boolean => distances(w).thali <= SPEC.success.thali;
export function spoonDone(w: World): boolean { const far = distances(w); return far.bowlEnd <= SPEC.success.spoon && far.tailEnd <= SPEC.success.spoon; }
export const inPlace = (w: World): boolean => w[AT.tipped] === 0 && thaliDone(w) && (w[AT.spoon] !== 1 || spoonDone(w));

/** Counts the moves in a row that everything has been in its outline. Called once after every move. */
export function count(w: World): void { w[AT.held] = inPlace(w) ? w[AT.held]! + 1 : 0; }
export const succeeded = (w: World): boolean => w[AT.held]! >= SPEC.success.hold;

/** The partial score: for each object the share of its first distance that has been covered, and the average over the objects. */
export function placement(w: World): number {
  const far = distances(w), share = (now: number, first: number) => (first > 0 ? Math.min(1, Math.max(0, 1 - now / first)) : 1);
  const thali = share(far.thali, w[AT.thaliFar]!);
  return w[AT.spoon] === 1 ? (thali + share(far.spoon, w[AT.spoonFar]!)) / 2 : thali;
}

/**
 * Something that a visitor, or the shove, did before a move. The numbers are the ones a link can hold: x and y as
 * shares of the table in 65,535 parts, and the cosine and sine the same way from -1 to 1.
 */
export interface Change { move: number; body: Body; present: boolean; x: number; y: number; cos: number; sin: number }
export const PARTS = 65535;
export const asPart = (share: number): number => Math.min(PARTS, Math.max(0, Math.round(share * PARTS)));
export const toLink = (v: number): number => asPart(v) / PARTS;
const turnToLink = (v: number): number => (asPart((v + 1) / 2) / PARTS) * 2 - 1;

/** Sixteen directions, a sixteenth of a turn apart, made with square roots alone. */
const AROUND: readonly (readonly [number, number])[] = (() => {
  const half = Math.SQRT1_2, c = Math.sqrt((1 + half) / 2), s = Math.sqrt((1 - half) / 2), first = [[1, 0], [c, s], [half, half], [s, c]] as const;
  return [0, 1, 2, 3].flatMap((quarter) => first.map(([x, y]) => (quarter === 0 ? [x, y] : quarter === 1 ? [-y, x] : quarter === 2 ? [-x, -y] : [y, -x]) as [number, number]));
})();

/** The least room between a thing that is put down and whatever is there already. */
const ROOM = 0.001;
function moved(shape: Placed, x: number, y: number): Placed { return { ...shape, x, y }; }
/** The nearest place to a wanted one where a shape touches nothing: the wanted one, then rings around it a hundredth apart. */
export function freePlace(w: World, body: Body, wanted: Placed): [number, number] | null {
  const others = shapesOn(w, body).map(([, shape]) => shape), fits = (x: number, y: number) => { const s = moved(wanted, toLink(x), toLink(y)); return wallGap(s) >= ROOM && others.every((o) => gap(s, o) >= ROOM); };
  if (fits(wanted.x, wanted.y)) return [wanted.x, wanted.y];
  for (let ring = 1; ring <= 140; ring++) for (const [dx, dy] of AROUND) {
    const x = wanted.x + 0.01 * ring * dx, y = wanted.y + 0.01 * ring * dy;
    if (x > 0 && x < 1 && y > 0 && y < 1 && fits(x, y)) return [x, y];
  }
  return null;
}

/** What a hand asked for, as the change that the table will take: rounded as a link rounds it, and out of everything's way. Null when there is no room at all. */
export function settle(w: World, move: number, body: Body, x: number, y: number, cos = 1, sin = 0): Change | null {
  const size = length(cos, sin), c = turnToLink(size > 0 ? cos / size : 1), s = turnToLink(size > 0 ? sin / size : 0), n = length(c, s);
  const place = freePlace(w, body, body === 'spoon' ? spoonAt(x, y, c / n, s / n) : disc(x, y, RADIUS[body]));
  return place && { move, body, present: true, x: toLink(place[0]), y: toLink(place[1]), cos: c, sin: s };
}
export const takeAway = (move: number): Change => ({ move, body: 'tumbler', present: false, x: 0, y: 0, cos: 1, sin: 0 });

/** Puts a change on the table. False when it cannot be there, which only a link from somebody else can ask for: it is then moved to the nearest free place. */
export function apply(w: World, change: Change): boolean {
  if (!change.present) { w.fill(0, AT.tumbler, AT.tumbler + 8); return true; }
  const n = length(change.cos, change.sin) || 1, c = change.cos / n, s = change.sin / n, body = change.body;
  const place = freePlace(w, body, body === 'spoon' ? spoonAt(change.x, change.y, c, s) : disc(change.x, change.y, RADIUS[body]));
  if (!place) return false;
  put(w, body, toLink(place[0]), toLink(place[1]), body === 'spoon' ? c : 1, body === 'spoon' ? s : 0);
  w[AT.held] = 0;
  return place[0] === change.x && place[1] === change.y;
}

/** The object the fingertip is nearest to, which is the one it is pushing or about to push. */
export function pushed(w: World): 'thali' | 'spoon' {
  const finger = shapeOf(w, 'finger');
  return present(w, 'spoon') && gap(finger, shapeOf(w, 'spoon')) < gap(finger, shapeOf(w, 'thali')) ? 'spoon' : 'thali';
}

/** The Board's shove: the object being pushed is knocked a set distance in a direction that the layout's number settles. */
export function shove(w: World, layout: number, far: number): Change | null {
  const next = stream(pcg((layout ^ 0x5b0fe) >>> 0));
  let dx = 0, dy = 0, size = 0;
  do { dx = 2 * next() - 1; dy = 2 * next() - 1; size = length(dx, dy); } while (size > 1 || size < 0.1);
  const body = pushed(w), at = AT[body];
  return settle(w, SPEC.shove.move, body, w[at + PART.x]! + (dx / size) * far, w[at + PART.y]! + (dy / size) * far, w[at + PART.cos]!, w[at + PART.sin]!);
}
