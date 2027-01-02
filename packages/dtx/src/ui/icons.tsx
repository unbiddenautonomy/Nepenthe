import type { JSX } from 'solid-js';

/** Sixteen-pixel line drawings. Each is one path, drawn in the colour of the text around it. */
const PATHS = {
  cursor: 'M8 2v12M2 8h12', trend: 'M3 12.5 13 3.5M3 12.5a1 1 0 1 0 0 .01M13 3.5a1 1 0 1 0 0 .01', level: 'M2 8h12M5 6.5v3', channel: 'M2 10 12 3M4 14l10-7',
  fib: 'M2 3h12M2 6.5h12M2 9h12M2 13h12', box: 'M3 4h10v8H3z', note: 'M4 4h8M8 4v9M6 13h4', measure: 'M2.5 11 11 2.5l2.5 2.5L5 13.5zM5.5 8l1.5 1.5M8 5.5 9.5 7',
  plan: 'M3 3v10M3 5h10M3 11h10M6 8h7', magnet: 'M4 3v5a4 4 0 0 0 8 0V3M4 5.5h2.5M9.5 5.5H12M6.5 3v5a1.5 1.5 0 0 0 3 0V3',
  search: 'M7 2.5a4.5 4.5 0 1 0 0 9 4.5 4.5 0 0 0 0-9M10.3 10.3 14 14', pause: 'M5.5 3.5v9M10.5 3.5v9', step: 'M4 3.5v9l6-4.5zM12.5 3.5v9', next: 'M3 4v8l5-4zM8 4v8l5-4z', lock: 'M4 7.5h8V13H4zM5.5 7.5V5a2.5 2.5 0 0 1 5 0v2.5',
  markets: 'M2.5 4h11M2.5 8h11M2.5 12h7', chart: 'M4.5 2.5V5M4.5 10v3.5M3 5h3v5H3zM11.5 2v2M11.5 9v3M10 4h3v5h-3z', trade: 'M5 13V3M2.5 5.5 5 3l2.5 2.5M11 3v10M8.5 10.5 11 13l2.5-2.5', positions: 'M2.5 5.5h11v7h-11zM6 5.5V3.5h4v2M2.5 8.5h11', play: 'M5 3v10l8-5z',
  sun: 'M8 5.2a2.8 2.8 0 1 0 0 5.6 2.8 2.8 0 0 0 0-5.6M8 1.5v1.3M8 13.2v1.3M1.5 8h1.3M13.2 8h1.3M3.4 3.4l.9.9M11.7 11.7l.9.9M3.4 12.6l.9-.9M11.7 4.3l.9-.9', moon: 'M13 9.5A5.5 5.5 0 0 1 6.5 3a5.5 5.5 0 1 0 6.5 6.5', close: 'M4 4l8 8M12 4l-8 8', right: 'M6 3.5 10.5 8 6 12.5', down: 'M4 6.5 8 10.5l4-4',
  eye: 'M1.5 8S4 3.8 8 3.8 14.5 8 14.5 8 12 12.2 8 12.2 1.5 8 1.5 8M8 6.2a1.8 1.8 0 1 0 0 3.6 1.8 1.8 0 0 0 0-3.6', bin: 'M3 4.5h10M6.5 4.5V3h3v1.5M4.5 4.5l.6 8.5h5.8l.6-8.5', pencil: 'M3 13l.7-2.9L10.6 3.2l2.2 2.2-6.9 6.9zM9.2 4.6l2.2 2.2', compare: 'M2 11.5l3.5-4 3 2.5L14 4M2 5.5l3 2 3.5-3L14 11',
  bell: 'M8 2.5a3.5 3.5 0 0 0-3.5 3.5c0 3.4-1.5 4.5-1.5 4.5h10S11.5 9.4 11.5 6A3.5 3.5 0 0 0 8 2.5M6.8 13a1.3 1.3 0 0 0 2.4 0', sound: 'M2.5 6.2v3.6H5l3.5 2.7v-9L5 6.2zM11 6a3 3 0 0 1 0 4M12.8 4.2a5.5 5.5 0 0 1 0 7.6', silent: 'M2.5 6.2v3.6H5l3.5 2.7v-9L5 6.2zM11 6.5l3 3M14 6.5l-3 3', more: 'M4 8h.01M8 8h.01M12 8h.01', check: 'M3 8.5 6.5 12 13 4.5', flip: 'M3 4h10v8H3zM3 7h10M7 7v5', minus: 'M4 8h8', plus: 'M4 8h8M8 4v8', target: 'M8 3a5 5 0 1 0 0 10A5 5 0 0 0 8 3M8 1v3M8 12v3M1 8h3M12 8h3',
};
export type IconName = keyof typeof PATHS;
export const Icon = (p: { of: IconName }): JSX.Element =>
  <svg class="icon" viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.35" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d={PATHS[p.of]} /></svg>;
