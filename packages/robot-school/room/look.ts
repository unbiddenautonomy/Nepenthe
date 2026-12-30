/**
 * How the room looks: every size and timing that is a matter of taste. The colours are in the site's own `tokens.css`
 * and in the first lines of `room.css`. Nothing else in the room may hold one. Lengths on the table are in table widths.
 */
export const LOOK = {
  line: 0.0035, dash: [0.012, 0.009] as const,
  /** How far the shadow of a thing falls, and how soft it is. */
  shadow: { down: 0.006, soft: 0.02 },
  /** The cloth at each place of a big table, from the middle of its thali. */
  cloth: { left: -0.255, top: -0.27, wide: 0.5, tall: 0.4 },
  /** The thinking view: how faint the plans that are not taken are, how thick the lines, and how many moves the others take to fade. */
  fan: { faint: 0.34, thin: 0.0026, thick: 0.0085, fades: 5 },
  /** How near a hand has to be to take hold of a thing, and how far an arrow key moves one. */
  reach: { mouse: 0.004, finger: 0.03 }, nudge: 0.03,
  /** How long the table is held while a plan forms, in thousandths of a second. */
  hold: 250,
  /** Record mode: how near the pointer has to come to take hold of the fingertip, and how far it then moves to begin. */
  take: 0.045, begin: 0.008,
  /** How long a finished episode is shown before the next one, in thousandths of a second. */
  after: 900, afterMiss: 1500,
  /** The widest page that counts as a phone, in CSS pixels. `room.css` names it too. */
  phone: 760,
  /** The Board's charts, in CSS pixels: how tall a row is, how big a dot, how far apart two dots stand, and the share of the width kept clear at each end. */
  strip: { tall: 36, dot: 4, spread: 5, edge: 0.02 },
} as const;
/** The site's seven accents, as `tokens.css` has them. */
export const ACCENTS = ['blue', 'cyan', 'violet', 'mint', 'amber', 'coral', 'lime'] as const;

/** The inks of the table, by what they are for, and the style sheet's name for each. */
const NAMES = { tray: 'tray', trayEdge: 'tray-edge', outline: 'outline', done: 'done', steel: 'steel', steelLow: 'steel-low', steelEdge: 'steel-edge', glass: 'glass', glassEdge: 'glass-edge', tipped: 'tip', finger: 'finger', fingerRing: 'acc', ink: 'fg', shade: 'shade', others: 'crowd', taken: 'acc', thread: 'thread', stretched: 'tip' } as const;
export const INK = Object.fromEntries(Object.keys(NAMES).map((k) => [k, ''])) as Record<keyof typeof NAMES, string>;
/** Reads the inks from the style sheet, so that day, night and the accent reach the canvas too. */
export function readInk(): void {
  const swatch = document.body.appendChild(document.createElement('i'));
  for (const [ink, name] of Object.entries(NAMES)) { swatch.style.color = `var(--${name})`; INK[ink as keyof typeof NAMES] = getComputedStyle(swatch).color; }
  swatch.remove();
}
