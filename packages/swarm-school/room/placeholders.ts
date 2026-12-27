/**
 * Every colour, size and timing that is a matter of taste. All of it is a stand-in until the room gets its look in
 * slice 11, and nothing else in the room may hold one.
 */
import type { FloorKind } from '../core/ground.ts';
import type { Colour, Ink } from '../gpu/field.ts';

export interface Theme { page: string; text: string; soft: string; line: string; press: string; onPress: string; field: string; ink: RoomInk }
/** The field's inks, and the house creature's in a race. */
export type RoomInk = Ink & { rival: Colour; thickRival: number };
const ink = (of: Pick<RoomInk, 'crowd' | 'champion' | 'rival' | 'floor' | 'ice'>): RoomInk => ({ thick: 1, thickChampion: 3, thickRival: 1.5, ...of });
export const THEMES: Record<'light' | 'dark', Theme> = {
  light: { page: '#ffffff', text: '#14181d', soft: '#4d5865', line: '#cfd6de', press: '#0b57c2', onPress: '#ffffff', field: '#eef2f6', ink: ink({ crowd: [0.42, 0.47, 0.54, 0.1], champion: [0.043, 0.341, 0.761, 1], rival: [0.3, 0.34, 0.4, 1], floor: [0.72, 0.76, 0.81, 1], ice: [0.55, 0.78, 0.92, 1] }) },
  dark: { page: '#101418', text: '#eef1f4', soft: '#a9b4c0', line: '#323b45', press: '#7db4ff', onPress: '#08111d', field: '#171d23', ink: ink({ crowd: [0.5, 0.55, 0.62, 0.1], champion: [0.49, 0.706, 1, 1], rival: [0.66, 0.71, 0.75, 1], floor: [0.24, 0.28, 0.33, 1], ice: [0.24, 0.46, 0.6, 1] }) },
};
export const SIZE = {
  /** Body lengths across the field, on a narrow screen and on a wide one. */
  narrow: 7, wide: 12, wideFrom: 720,
  /** How far up the field the floor lies, as a share of its height. */
  floorAt: 0.22,
  /** The room in pixels that the walking mark's words need on its right. */
  label: 120,
  /** The distance chart: body lengths from, to, and to a bar. */
  bar: { from: -2, to: 14, step: 0.5 },
} as const;
export const TIME = {
  /** Frames between two looks at how far the replay has got. */
  look: 6,
  /** The share of the way to the middle of the swarm that the camera goes in a frame. */
  follow: 0.08,
  /** Milliseconds between two writes of the counters, so that they can be read. */
  counters: 250,
  /** Milliseconds that the button says a link was copied. */
  copied: 2000,
  /** Milliseconds between two generations of a recorded lesson. */
  between: 500,
} as const;
/** The racers' names: their size in pixels, and how far over its creature each one stands. */
export const NAME = { size: 14, mine: 10, house: 28 } as const;
/**
 * The drawing sheet. How far off a finger and a mouse may be, in pixels, and the least and the most of that in squares.
 * Then how far a press has to travel before it is a drag, in squares.
 */
export const TOUCH = { finger: 22, mouse: 10, least: 0.45, most: 0.9, drag: 0.6 } as const;
/** What the floors are called on the page. */
export const FLOOR_NAMES: Record<FloorKind, string> = { flat: 'Flat', tilt: 'Tilt', steps: 'Steps', gap: 'A gap', ice: 'Ice' };
/** The swarms on the dial. The twin always takes the first. */
export const SWARMS = [256, 1024, 4096, 16384] as const;
/** The seed of the opening run. A typical one: at 256 creatures it walks after 25 generations, the middle of seeds 1 to 20. */
export const SEED = 7;
/** How see-through a creature of the crowd is made as the swarm grows, so that a large one is still a cloud and a small one can be seen. */
export const fade = (alpha: number, creatures: number): number => Math.max(0.02, alpha * Math.min(2.5, SWARMS[0] / creatures));
