/** The Stage: opens a project in a frame on a tap, one at a time. Both modes mount it. */
import { connect } from '../lib/messages.ts';

type Open = { root: HTMLElement; frame: HTMLIFrameElement; line: { close(): void }; focus: HTMLElement | null };
let current: Open | null = null;
const small = matchMedia('(max-width: 820px)');

export function openStage(root: HTMLElement) {
  const { id, src, title } = root.dataset;
  if (!src || !id) return;
  closeStage();
  const pane = root.querySelector<HTMLElement>('[data-pane]')!;
  pane.querySelector('video')?.pause();
  const frame = document.createElement('iframe');
  frame.title = `${title}, running`;
  frame.allow = 'autoplay; fullscreen; gamepad; accelerometer; gyroscope; clipboard-write';
  frame.setAttribute('sandbox', 'allow-scripts allow-same-origin allow-forms allow-modals allow-popups allow-pointer-lock allow-downloads');
  const url = new URL(src, location.href);
  frame.src = url.href;
  pane.append(frame);
  const line = connect({
    frame: frame.contentWindow!, origin: url.origin, id,
    signals: root.dataset.signals?.split(',') ?? [], controls: root.dataset.controls?.split(',') ?? [],
    onMessage: (m) => root.dispatchEvent(new CustomEvent('project', { detail: m, bubbles: true })),
  });
  frame.addEventListener('load', () => {
    line.send({
      v: 1, type: 'hello', muted: false,
      theme: document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light',
      reducedMotion: matchMedia('(prefers-reduced-motion: reduce)').matches,
    });
    frame.focus();
  });
  current = { root, frame, line, focus: document.activeElement as HTMLElement | null };
  root.dataset.on = '';
  sync(root, true);
  if (small.matches) document.documentElement.classList.add('stage-full');
  else pane.scrollIntoView({ block: 'center' });
}

export function closeStage() {
  if (!current) return;
  const { root, frame, line, focus } = current;
  current = null;
  if (document.fullscreenElement) void document.exitFullscreen();
  line.close();
  frame.remove();
  delete root.dataset.on;
  document.documentElement.classList.remove('stage-full');
  sync(root, false);
  focus?.focus();
  root.querySelector('video')?.play().catch(() => {});
}

function sync(root: HTMLElement, on: boolean) {
  for (const el of root.querySelectorAll<HTMLElement>('[data-when]')) el.hidden = (el.dataset.when === 'on') !== on;
}
export const stageOn = () => current !== null;

// Without scripts the button is a plain link to the project. With them it opens and closes the window.
// The listeners sit on the document, because the portal brings in new windows.
document.addEventListener('click', (e) => {
  const at = e.target as Element, root = at.closest<HTMLElement>('[data-stage]');
  if (!root) return;
  if (at.closest('[data-power]')) { e.preventDefault(); if ('on' in root.dataset) closeStage(); else openStage(root); }
  if (at.closest('[data-close]')) closeStage();
  if (at.closest('[data-full]')) void root.querySelector('[data-pane]')!.requestFullscreen?.();
});
document.addEventListener('keydown', (e) => {
  if (e.key === ' ' && (e.target as Element).closest?.('[data-power]')) { e.preventDefault(); (e.target as HTMLElement).click(); }
  if (e.key === 'Escape' && current) { e.stopImmediatePropagation(); closeStage(); }
});
