/**
 * Checks that every part of the rulebook says where it was read and when, and warns about any source read more than
 * 120 days ago. Usage: node scripts/check-rulebook.ts. It stops the build for a missing source, and only warns of an old one.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export const STALE_DAYS = 120;
export interface Sources { sources: Record<string, { title: string; url: string; read: string }> }
type Part = Record<string, unknown>;
const load = <T>(name: string): T => JSON.parse(readFileSync(new URL(`../rulebook/${name}.json`, import.meta.url), 'utf8')) as T;

export interface Rules { rulebook: Part; calendar: Part; universe: { from: Record<string, string[]>; indices: Part[]; companies: Part[] }; cues: { cues: Part[] }; sources: Sources }
export const loadRules = (): Rules => ({ rulebook: load('rulebook'), calendar: load('calendar'), universe: load('universe'), cues: load('cues'), sources: load('sources') });

export function checkRulebook({ rulebook, calendar, universe, cues, sources: { sources } }: Rules, today: Date): { problems: string[]; warnings: string[] } {
  const problems: string[] = [], used = new Set<string>(), ageOf = (day: string) => (today.getTime() - Date.parse(`${day}T00:00:00Z`)) / 86_400_000;
  const cite = (what: string, from: unknown) => {
    if (!Array.isArray(from) || from.length === 0) { problems.push(`${what} names no source`); return; }
    for (const s of from as string[]) { used.add(s); if (!sources[s]) problems.push(`${what} names ${s}, which sources.json does not hold`); }
  };
  for (const [file, parts] of [['rulebook', rulebook], ['calendar', calendar]] as const) for (const [name, part] of Object.entries(parts)) {
    if (name === 'note') continue;
    if (name === 'holidays') for (const [year, list] of Object.entries(part as Part)) cite(`calendar: holidays of ${year}`, (list as Part).from);
    else cite(`${file}: ${name}`, (part as Part).from);
  }
  for (const part of ['indices', 'levelsOn']) cite(`universe: ${part}`, universe.from[part]);
  for (const column of new Set(universe.companies.flatMap(Object.keys))) if (column !== 'id' && column !== 'name') cite(`universe: ${column}`, universe.from[column]);
  for (const c of cues.cues) if (c.own !== true) cite(`cues: ${String(c.id)}`, c.from);
  for (const [name, s] of Object.entries(sources)) {
    if (!used.has(name)) problems.push(`sources.json holds ${name}, which nothing names`);
    if (!s.url.startsWith('https://') || !s.title) problems.push(`${name} needs a title and a link`);
    if (!/^\d{4}-\d\d-\d\d$/.test(s.read) || !(ageOf(s.read) >= -1)) problems.push(`${name} needs the day it was read`);
  }
  const warnings = Object.entries(sources).filter(([, s]) => ageOf(s.read) > STALE_DAYS)
    .map(([name, s]) => `${name} was read ${Math.floor(ageOf(s.read))} days ago, on ${s.read}. Read it again: ${s.url}`);
  const last = Object.keys(calendar.holidays as Part).sort().at(-1)!;
  if (ageOf(`${last}-12-31`) > -STALE_DAYS) warnings.push(`The holiday lists end with ${last}. Add the next year's.`);
  return { problems, warnings };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { problems, warnings } = checkRulebook(loadRules(), new Date());
  for (const w of warnings) console.warn(process.env.GITHUB_ACTIONS ? `::warning::${w}` : `Warning: ${w}`);
  if (problems.length) { console.error(problems.join('\n')); process.exit(1); }
  console.log(`The rulebook names a source for every part${warnings.length ? '' : `, and none is older than ${STALE_DAYS} days`}.`);
}
