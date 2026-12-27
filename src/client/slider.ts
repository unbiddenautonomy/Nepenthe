/** The slider: a row the browser scrolls and snaps. It never moves by itself. */
import { all, one, settle, still } from './env.ts';
import { playLoop } from './loops.ts';
import { prefetch } from './portal.ts';

const track = one('#track');
if (track) {
  const slides = [...track.children] as HTMLElement[], box = track.parentElement!;
  const pips = all<HTMLButtonElement>('[data-to]', box), count = one('.count', box)!;
  const pad = (n: number) => String(n).padStart(2, '0');
  let now = -1;
  const place = () => Math.max(0, Math.min(slides.length - 1, Math.round(track.scrollLeft / track.clientWidth)));
  const go = (i: number, jump = false) => {
    const n = slides.length;
    track.scrollTo({ left: slides[(i + n) % n]!.offsetLeft, behavior: still || jump ? 'instant' : 'smooth' });
  };
  const set = (i: number) => {
    if (i === now) return;
    now = i;
    count.textContent = `${pad(i + 1)}/${pad(slides.length)}`;
    settle(one('h3', slides[i]!));
    pips.forEach((p, k) => (k === i ? p.setAttribute('aria-current', 'true') : p.removeAttribute('aria-current')));
    playLoop(one<HTMLVideoElement>('video', slides[i]!));
    void prefetch(one<HTMLAnchorElement>('a', slides[i]!)!.pathname).catch(() => {});
  };
  track.addEventListener('scroll', () => set(place()), { passive: true });
  box.addEventListener('click', (e) => {
    const b = (e.target as Element).closest<HTMLElement>('[data-step],[data-to]');
    if (b) go(b.dataset.to ? Number(b.dataset.to) : place() + Number(b.dataset.step));
  });
  track.addEventListener('keydown', (e) => {
    const to = { ArrowRight: place() + 1, ArrowLeft: place() - 1, Home: 0, End: slides.length - 1 }[e.key];
    if (to === undefined) return;
    e.preventDefault();
    go(to);
  });
  let width = track.clientWidth;
  new ResizeObserver(() => { if (track.clientWidth !== width) { width = track.clientWidth; go(Math.max(0, now), true); } }).observe(track);

  // Links such as "#on-rangrez", used all over Home, bring that project's slide forward.
  document.addEventListener('click', (e) => {
    const slide = slides.find((s) => `#${s.id}` === (e.target as Element).closest('a')?.hash);
    if (!slide) return;
    e.preventDefault();
    go(slides.indexOf(slide), true);
    one('#things')!.scrollIntoView({ behavior: still ? 'instant' : 'smooth' });
    one('.btn', slide)!.focus({ preventScroll: true });
  });
  // The portal closes into the project it showed last.
  document.addEventListener('portal-aim', (e) => { const i = slides.findIndex((s) => s.dataset.from === (e as CustomEvent<string>).detail); if (i >= 0) go(i, true); });
  document.addEventListener('portal-closed', () => { now = -1; set(place()); });
  new IntersectionObserver(([e]) => { if (e!.isIntersecting) set(place()); else { now = -1; playLoop(null); } }, { threshold: 0.3 }).observe(track);
}
