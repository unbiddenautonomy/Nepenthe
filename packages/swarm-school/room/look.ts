/**
 * How the room looks: every size and timing that is a matter of taste. The colours are in `tokens.css`, which is the
 * site's own file, and in the first lines of `room.css`. Nothing else in the room may hold one.
 */
import type { FloorKind } from '../core/ground.ts';
import type { Colour, Ink } from '../gpu/field.ts';

/** The site's seven accents, as `tokens.css` has them. */
export const ACCENTS = ['blue', 'cyan', 'violet', 'mint', 'amber', 'coral', 'lime'] as const;
/** How thick a creature drawn in full is, and its rival in a race, on a wide field and on a narrow one, where bodies are half the size. */
const STAR = { wide: { thickStar: 4.5, thickRival: 3 }, narrow: { thickStar: 2.6, thickRival: 1.8 } } as const;
/** The field's inks, the house creature's in a race, that of food, and what the names over the racers are written in. */
export type RoomInk = Ink & { food: Colour; rival: Colour; thickRival: number; words: string; font: string };
/** Reads the inks from the style sheet, so that day, night and the accent reach the canvases too. */
export function readInk(narrow: boolean): RoomInk {
  const swatch = document.body.appendChild(document.createElement('i')), pen = Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d', { willReadFrequently: true })!;
  const ink = (name: string, alpha = 1): Colour => {
    swatch.style.color = `var(--${name})`; pen.fillStyle = getComputedStyle(swatch).color; pen.fillRect(0, 0, 1, 1);
    const [r, g, b] = pen.getImageData(0, 0, 1, 1).data; return [r! / 255, g! / 255, b! / 255, alpha];
  };
  const inks = { crowd: ink('crowd', 0.1), muscle: ink('acc'), bone: ink('fg'), floor: ink('floor'), edge: ink('floor-edge'), ice: ink('ice'), rival: ink('mute'), food: ink('series-2'), words: getComputedStyle(document.body).color, font: getComputedStyle(document.body).fontFamily };
  swatch.remove();
  return { thick: 1, ...STAR[narrow ? 'narrow' : 'wide'], line: 2, pale: 0.4, ...inks };
}
/** The Board's strip charts, in pixels: how tall one is, its dots, and how far the dots are spread so that they can be told apart. Then the share of the width that the scale takes when some runs never got there, and the edge that keeps a dot whole. */
export const CHART = { strip: 32, dot: 4, spread: 4.5, never: 0.78, edge: 0.03 } as const;
export const SIZE = {
  /** Body lengths across the field, on a narrow screen and on a wide one. */
  narrow: 7, wide: 12, wideFrom: 720,
  /** How far up the field the floor lies, as a share of its height. */
  floorAt: 0.22,
  /** Body lengths across a picture in the exploit gallery, and the shortest body that this is counted for, in the world's own units. */
  exploit: 8, exploitLeast: 0.15,
  /** On the wall of bodies that evolve: how many squares of the drawing grid a place shows, how far up it the floor lies, and how thick a muscle is, in pixels. Then the squares between two marks on the floor, and the steps in which the camera catches up. */
  evolved: { cells: 20, floorAt: 0.14, thick: 2.2, marks: 5, follow: 25 },
  /** Body lengths between two lamps on the wall behind the field. */
  bay: 5,
  /** The swarm's strip: where it begins and how much it shows, in body lengths, how far up it the floor lies, and the room that a creature needs over its floor. The chart of how far they got has the same scale. */
  strip: { from: -2, wide: 24, floorAt: 0.14, room: 1.2 },
  /** Where it begins for creatures that eat, which also walk back. */
  grazes: -8,
  /** The distance chart: body lengths from, to, and to a bar. */
  bar: { from: -2, to: 22, step: 0.75 },
  /** The same for creatures that eat, whose hunger counts against them. */
  worth: { from: -24, to: 24, step: 1.5 },
  /** Food on the field: how wide a piece is, then the store over the creature, how wide and high it is and how far over the head it stands, in body lengths. */
  food: { wide: 0.16, store: { wide: 0.9, high: 0.07, over: 0.35 } },
} as const;
export const TIME = {
  /** Frames between two looks at how far the replay has got. */
  look: 6,
  /** The share of the way to the walker that the camera goes in a frame. */
  follow: 0.08,
  /** Milliseconds between two writes of the counters, so that they can be read. */
  counters: 250,
  /** Milliseconds that the button says a link was copied. */
  copied: 2000,
  /** Milliseconds between two generations of a recorded lesson. */
  between: 500,
} as const;
/** The racers' names: their size in pixels, and how far over its creature each one stands. */
export const NAME = { size: 14, mine: 14, house: 34 } as const;
/**
 * The drawing sheet. How far off a finger and a mouse may be, in pixels, and the least and the most of that in squares.
 * Then how far a press has to travel before it is a drag, in squares.
 */
export const TOUCH = { finger: 22, mouse: 10, least: 0.45, most: 0.9, drag: 0.6 } as const;
/** The small lines of a creature's muscles: how wide a cell is at least, how tall it is, and the room between two, in pixels. */
export const TRACE = { wide: 112, high: 30, gap: 14 } as const;
/** What the floors are called on the page. */
export const FLOOR_NAMES: Record<FloorKind, string> = { flat: 'Flat', tilt: 'Tilt', steps: 'Steps', gap: 'A gap', ice: 'Ice' };
/** The swarms on the dial. The second is the one that every recorded lesson has. */
export const SWARMS = [128, 512, 2048, 8192] as const;
/** Whether the visitor asked for less motion, on their device or through the site. */
export interface Still { readonly matches: boolean }
/** The seed of the opening run. A typical one: 512 dogs in an animal's world make a good walker in 21 generations, the middle of seeds 1 to 20, which take from 12 to 35. */
export const SEED = 4;
/** How see-through a creature of the crowd is made as the swarm grows, so that a large one is still a cloud and a small one can be seen. */
export const fade = (alpha: number, creatures: number): number => Math.max(0.02, alpha * Math.min(2.5, SWARMS[0] / creatures));
