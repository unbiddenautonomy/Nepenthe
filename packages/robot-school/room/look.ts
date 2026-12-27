/**
 * Every colour, size and time that a person sees, in one place. These are placeholders until the look is settled in
 * slice 11, and nothing else in the room may hold one. Lengths on the table are in table widths.
 */
export const LOOK = {
  table: '#e7e2d8', tray: '#cfc6b4', trayEdge: '#b3a78f', outline: '#7d745f', done: '#2f7d4f',
  thali: '#b9c0c6', thaliEdge: '#7c858c', spoon: '#a4acb3', spoonEdge: '#6c747b', tumbler: '#9fc4cf', tumblerEdge: '#4f7f8d', tipped: '#c0392b',
  finger: '#3b3550', ink: '#23202b', thread: '#8a83a0', stretched: '#d9622b',
  line: 0.0035, dash: [0.012, 0.009] as const,
  /** The thinking view: the plans that are weighed and the one that is taken, how faint, and how many moves the others take to fade. */
  fan: { others: '#5b4fc4', taken: '#d9622b', faint: 0.28, thin: 0.0026, thick: 0.007, fades: 5 },
  /** How near a hand has to be to take hold of a thing, and how far an arrow key moves one. */
  reach: { mouse: 0.004, finger: 0.03 }, nudge: 0.03,
  /** How long the table is held while a plan forms, in thousandths of a second. */
  hold: 250,
  /** Record mode: how near the pointer has to come to take hold of the fingertip, and how far it then moves to begin. */
  take: 0.045, begin: 0.008,
  /** How long a finished episode is shown before the next one, in thousandths of a second. */
  after: 900, afterMiss: 1500,
} as const;
