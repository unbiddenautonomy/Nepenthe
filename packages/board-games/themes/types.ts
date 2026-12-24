/** What a theme folder holds. A theme is only looks: nothing here can reach a rule, a position or a bot. */
import type { Kind } from '@nepenthe/board-core/game';

/** A solid material. `map` names a picture in the theme's own `textures` folder. */
export type Stuff = {
  map?: string;
  /** Tint over the picture, or the whole colour without one. */
  colour?: string;
  rough: number;
  metal?: number;
  /** A clear polish on top, 0 to 1. */
  polish?: number;
  /** How large the picture lies on the piece: units of board for one repeat. */
  scale?: number;
  /** Light soaks a little way into the stone and comes back out in this colour, mostly where it is thin. `base` is how bright the picture is on the whole, 0 to 1: veins brighter than that glow more. */
  soak?: { colour: string; deep: number; base?: number };
  /** Thin colours in the reflections, as inside a shell. 0 to 1, on laptops only. */
  pearl?: number;
  /** A soft band of light that lies across the grain, as on moonstone and tiger's eye. A higher `tight` is narrower. */
  sheen?: { colour: string; tight: number; power: number };
};
/** One of the stones a theme offers for the dark side. It changes only what is named here. */
export type Stone = { id: string; name: string; dark: Stuff; flat: [string, string, string]; sheet: string };
export type Surface = 'light' | 'dark' | 'squareLight' | 'squareDark' | 'frame' | 'line' | 'pointA' | 'pointB' | 'bed' | 'dice' | 'pips' | 'crown';

export type Theme = {
  id: string;
  name: string;
  order: number;
  /** One line under the name in the switch. */
  about: string;
  /** Page colours, as CSS custom properties. */
  page: { ground: string; ground2: string; ink: string; soft: string; hair: string; mark: string; alarm: string; good: string; key: string; onKey: string; flare: number; weight: number; dark: boolean };
  /** The flat board and its pieces. */
  flat: {
    squareLight: string; squareDark: string; pointA: string; pointB: string; bed: string; frame: string; line: string;
    /** Each side in the switch and the bars, from light to dark, and a letter on it while its pictures load. */
    light: [string, string, string]; dark: [string, string, string];
    dice: string; pips: string;
    /** Pictures of the pieces, one sheet a side, in the `flat` folder. */
    lightSheet: string; darkSheet: string;
  };
  solid: Record<Surface, Stuff>;
  /** The thin band round the foot of a piece. Left out, a piece is one material all through. */
  band?: Stuff;
  /** A metal line between the squares. */
  grid?: boolean;
  /** A strip let into the frame, between two metal lines. */
  strip?: Stuff;
  /** Other stones to choose from for the dark side. The first is the one the theme starts with. */
  stones?: Stone[];
  /** Which of them is worn. Filled in by the page. */
  stone?: string;
  /** Four pieces of wood joined at the corners, or one block. */
  frame: 'block' | 'mitred';
  cup?: Stuff;
  light: { sky: string; /** How strongly the room itself lights the pieces. */ room: number; key: string; keyPower: number; keyFrom: [number, number, number]; fill: number; windows: { at: [number, number, number]; size: [number, number]; power: number; colour: string }[]; exposure: number; pool?: number };
  /** One knock: how high, how long, how much of it is click, and how it rings. */
  sound: { pitch: number; ring: number; click: number; partials: number[]; wave: OscillatorType };
};
/** Pieces a theme may bring as finished models, as `pieces/<name>.glb` and `pieces/phone/<name>.glb`. */
export const MODEL_NAMES: (Kind | 'die')[] = ['king', 'queen', 'rook', 'bishop', 'knight', 'pawn', 'man', 'crown', 'checker', 'die'];
