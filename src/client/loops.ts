/** Recorded loops: loaded when needed, one at a time, and held on the poster when motion is unwanted. */
import { still } from './env.ts';
let playing: HTMLVideoElement | null = null;
export function playLoop(v: HTMLVideoElement | null) {
  if (playing && playing !== v) playing.pause();
  playing = v;
  if (!v || still) return;
  if (!v.src) v.src = v.dataset.src!;
  v.play().catch(() => {});
}
