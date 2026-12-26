/** The other face of a pane: its numbers in rows. Prices are whole paise until they are shown, so that a file holds plain rupees. */
export type Cell = string | number;
export interface Head { name: string; /** How its numbers read. `name` puts the mark on, and text is left as it is. */ as: 'text' | 'name' | 'price' | 'count' | 'number' | 'percent' | 'time' }
export interface Rows { title: string; /** The instrument all of it is about, whose name comes before the title. */ of?: string; heads: Head[]; rows: Cell[][] }

const two = (n: number) => String(n).padStart(2, '0');
/** The desk's times are seconds on the exchange's own clock, so they are read as if they were UTC. */
export function timeText(time: number, form: 'clock' | 'full' | 'day' = 'full'): string {
  const d = new Date(time * 1000), day = `${d.getUTCFullYear()}-${two(d.getUTCMonth() + 1)}-${two(d.getUTCDate())}`, clock = `${two(d.getUTCHours())}:${two(d.getUTCMinutes())}:${two(d.getUTCSeconds())}`;
  return form === 'clock' ? clock : form === 'day' || clock === '00:00:00' ? day : `${day} ${clock}`;
}
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
/** A moment in few letters, for a label: 24 Dec 09:15, or 24 Dec 2026 for a whole day. */
export function brieflyAt(time: number): string { const d = new Date(time * 1000), day = `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`; return time % 86_400 ? `${day} ${timeText(time, 'clock').slice(0, 5)}` : `${day} ${d.getUTCFullYear()}`; }
/** One cell for a file or the clipboard. A sign cannot go everywhere, so a simulated name ends in -TM there. */
function plain(cell: Cell, as: Head['as'], simulated: boolean): string {
  if (as === 'name') return `${cell}${simulated ? '-TM' : ''}`;
  if (typeof cell === 'string') return cell;
  return as === 'price' ? (cell / 100).toFixed(2) : as === 'percent' || as === 'number' ? cell.toFixed(2) : as === 'time' ? timeText(cell) : String(cell);
}
/** `tab` is what a spreadsheet takes from the clipboard. In a file, a cell is quoted when it needs it, and never starts a formula. */
export function toText({ heads, rows }: Rows, simulated: boolean, between: ',' | '\t'): string {
  const cell = (s: string) => { const safe = /^[=+@]/.test(s) || /^-\D/.test(s) ? `'${s}` : s; return between === ',' ? (/[",\n]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe) : safe.replaceAll(/[\t\n]/g, ' '); };
  return [heads.map((h) => h.name), ...rows.map((r) => r.map((c, i) => plain(c, heads[i]!.as, simulated)))].map((r) => r.map(cell).join(between)).join('\n');
}
/** RELIANCE-1m-TM.csv, or Watchlist-TM.csv. */
export const fileName = (title: string, simulated: boolean): string => `${title.replaceAll(/[^A-Za-z0-9&]+/g, '-').replace(/-+$/, '')}${simulated ? '-TM' : ''}.csv`;
