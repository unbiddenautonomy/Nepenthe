/** The Stage: opens a project in a frame on a tap, one at a time. Both modes mount it. */
import { connect } from '../lib/messages.ts';

type Open = { root: HTMLElement; frame: HTMLIFrameElement; line: { close(): void }; focus: HTMLElement | null };
let current: Open | null = null;
const small = matchMedia('(max-width: 719px)');

export function openStage(root: HTMLElement) {
  const { id, src, title } = root.dataset;
  if (!src || !id) return;
  closeStage();
  const pane = root.querySelector<HTMLElement>('.pane')!;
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
      theme: matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light',
      reducedMotion: matchMedia('(prefers-reduced-motion: reduce)').matches,
    });
    frame.focus();
  });
  current = { root, frame, line, focus: document.activeElement as HTMLElement | null };
  root.dataset.on = '';
  sync(root, true);
  if (small.matches) document.documentElement.classList.add('stage-full');
  else root.scrollIntoView({ block: 'center' });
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
  root.dispatchEvent(new CustomEvent('stage-closed', { bubbles: true }));
}

function sync(root: HTMLElement, on: boolean) {
  const power = root.querySelector<HTMLElement>('[data-power]');
  power?.setAttribute('aria-checked', String(on));
  for (const el of root.querySelectorAll<HTMLElement>('[data-when]')) el.hidden = (el.dataset.when === 'on') !== on;
}

for (const root of document.querySelectorAll<HTMLElement>('[data-stage]')) {
  // Without scripts the power control is a plain link to the project. With them it is a switch.
  const power = root.querySelector<HTMLElement>('[data-power]');
  if (power && root.dataset.src) {
    power.setAttribute('role', 'switch');
    sync(root, false);
    const toggle = (e: Event) => { e.preventDefault(); if ('on' in root.dataset) closeStage(); else openStage(root); };
    power.addEventListener('click', toggle);
    power.addEventListener('keydown', (e) => { if (e.key === ' ') toggle(e); });
  }
  root.querySelector('[data-full]')?.addEventListener('click', () => void root.querySelector('.pane')!.requestFullscreen?.());
  root.querySelector('[data-close]')?.addEventListener('click', closeStage);
}
addEventListener('keydown', (e) => { if (e.key === 'Escape') closeStage(); });
