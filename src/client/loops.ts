/** Recorded loops: loaded when needed, one at a time, and held on the poster when motion is unwanted. */
const still = matchMedia('(prefers-reduced-motion: reduce)');
let playing: HTMLVideoElement | null = null;
export function playLoop(v: HTMLVideoElement | null) {
  if (playing && playing !== v) playing.pause();
  playing = v;
  if (!v || still.matches) return;
  if (!v.src) v.src = v.dataset.src!;
  v.play().catch(() => {});
}
const inTuner = '[data-tuner]';
const seen = new IntersectionObserver((list) => {
  for (const e of list) {
    const v = e.target as HTMLVideoElement;
    if (e.isIntersecting && !v.closest('[data-on]')) playLoop(v);
    else v.pause();
  }
}, { threshold: 0.5 });
for (const v of document.querySelectorAll<HTMLVideoElement>('video[data-loop]')) if (!v.closest(inTuner)) seen.observe(v);
addEventListener('stage-closed', (e) => playLoop((e.target as HTMLElement).querySelector('video')));
