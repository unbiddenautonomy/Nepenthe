/** Milliseconds of an engine's time. */
export interface Budget {
  /** What the room takes of a frame, the replay included. */
  frame: number;
  /** What one slice aims for, so that a frame holds two and a late one is never long. */
  slice: number;
  /** What no slice may be planned to pass. */
  most: number;
  /** Creatures that the replay shows at most. */
  shown: number;
}
/** The browser draws with the same GPU, in the rest of the frame. Windows resets a GPU that is silent for about two seconds. */
export const BUDGET: Budget = { frame: 8, slice: 4, most: 50, shown: 4096 };
/** The twin has a thread to itself, so it may fill the frame. The browser's own pen draws its replay line by line, and more creatures than this are a slow blot. */
export const TWIN_BUDGET: Budget = { frame: 15, slice: 5, most: 50, shown: 128 };
