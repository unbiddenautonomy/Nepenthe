/** Milliseconds of the GPU's time. */
export const BUDGET = {
  /** What the room takes of a frame, the replay included. The browser draws in the rest. */
  frame: 8,
  /** What one slice aims for, so that a frame holds two and a late one is never long. */
  slice: 4,
  /** What no slice may be planned to pass. Windows resets a GPU that is silent for about two seconds. */
  most: 50,
} as const;
