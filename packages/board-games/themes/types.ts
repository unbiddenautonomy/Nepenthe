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
  /** A cut stone: light bends inside it. `ior` is how strongly. */
  gem?: { ior: number; glow: string; deep: string; clear?: boolean };
};
export type Surface = 'light' | 'dark' | 'lightTrim' | 'darkTrim' | 'squareLight' | 'squareDark' | 'frame' | 'line' | 'pointA' | 'pointB' | 'bed' | 'dice' | 'pips' | 'crown' | 'jewel' | 'table';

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
    /** Pieces: body from top to bottom, then outline and base ring. */
    light: [string, string, string, string]; dark: [string, string, string, string];
    dice: string; pips: string; crown: string;
  };
  solid: Record<Surface, Stuff>;
  /** Cut gems have flat facets instead of a turned, smooth outline. */
  facets?: boolean;
  /** Four pieces of wood joined at the corners, or one block. */
  frame: 'block' | 'mitred';
  cup?: Stuff;
  light: { sky: string; /** How strongly the room itself lights the pieces. */ room: number; key: string; keyPower: number; keyFrom: [number, number, number]; fill: number; windows: { at: [number, number, number]; size: [number, number]; power: number; colour: string }[]; exposure: number; pool?: number; sparkle?: boolean };
  /** One knock: how high, how long, how much of it is click, and how it rings. */
  sound: { pitch: number; ring: number; click: number; partials: number[]; wave: OscillatorType };
};
/** Pieces a theme may bring as finished models, as `pieces/<name>.glb` and `pieces/phone/<name>.glb`. */
export const MODEL_NAMES: (Kind | 'die')[] = ['king', 'queen', 'rook', 'bishop', 'knight', 'pawn', 'man', 'crown', 'checker', 'die'];
