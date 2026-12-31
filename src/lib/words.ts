/**
 * Every word about the site itself. `words:` in site.yaml names one file in words/, and only that file is read.
 * {thing}, {things}, {Thing}, {Things} and {name} are filled in here. {project}, {visitor} and {email} are filled in later,
 * by the page that knows them.
 */
import { z } from 'zod';

/** The one name drawn in letters of its own (fonts/mark.woff2). Any other name is set in plain Inter. */
export const MARKED = 'plAIground';

const line = z.string();
const head = z.strictObject({ kicker: line, title: line });
export const WordsFile = z
  .strictObject({
    name: line.min(1),
    /** The part of the name in the accent colour. Empty: the whole name takes it. */
    accent_letters: z.string(),
    title: line,
    description: line.max(200),
    voice: z.enum(['we', 'I']),
    settings: z.strictObject({
      theme: z.enum(['light', 'dark']),
      accent: z.enum(['blue', 'cyan', 'violet', 'mint', 'amber', 'coral', 'lime']),
      pages: z.strictObject({ with_me: z.boolean() }),
      client_lines: z.boolean(),
      repo_links: z.boolean(),
    }),
    /** What one project is called, and several. */
    thing: z.strictObject({ one: line, many: line }),
    nav: z.strictObject({ things: line, all: line, contact: line, house: line, site: line }),
    hero: z.strictObject({
      kicker: line, lead: line, types: z.array(line).min(1), sentence: line,
      jumps: z.strictObject({ about: line, offer: line, grid: line, things: line }),
    }),
    about: head.extend({
      /** May link to a project as [words](project-id). */
      text: z.array(line).min(1),
      /** A list of `live` or `building` fills itself from the project files. */
      facts: z.array(z.union([z.strictObject({ label: line, text: line }), z.strictObject({ label: line, list: z.enum(['live', 'building']) })])),
    }),
    offer: head.extend({
      /** The button under the cards, which leads to /with-me. Empty: no button. */
      link: line,
      proof: line,
      cards: z.array(z.strictObject({ title: line, line, points: z.array(line).optional(), proof: z.string().optional() })),
    }),
    /** The grid on Home: one cell per section, or one per skill. `soon` is the note on a cell with no project yet. */
    grid: head.extend({ by: z.enum(['section', 'skill']), names: z.record(z.string(), line), soon: z.record(z.string(), line) }),
    things: head.extend({ index_title: line, index_line: line, ask: line, subject: line }),
    contact: head.extend({
      line, placeholder: line, button: line, sent: line, sent_page: line, index_title: line, index_line: line,
      extra: z.array(z.strictObject({ label: line, href: z.string() })),
    }),
    with_me: z
      .strictObject({
        link: line, kicker: line, title: line, text: z.array(line),
        kinds: head, steps_head: head, steps: z.array(z.strictObject({ title: line, line })),
        results_head: head, results: z.array(line),
      })
      .nullable(),
    guide: z.strictObject({
      name: line,
      /** What the droid says until it answers from the list below. */
      line,
      empty: line, none: line, note: line, like: line,
      answers: z.array(z.strictObject({ words: z.array(line).min(1), text: line, link: z.enum(['contact', 'things', 'with_me']) })),
    }),
    /** Read by the House, which checks its own part. */
    house: z.record(z.string(), z.unknown()).optional(),
  })
  .superRefine((w, ctx) => {
    for (const k of ['hero', 'about', 'offer', 'grid', 'things', 'contact'] as const)
      if (w[k].kicker.includes(w.name)) ctx.addIssue({ code: 'custom', path: [k, 'kicker'], message: 'this line is set in capitals, which would change the spelling of the name' });
    if (!w.name.includes(w.accent_letters)) ctx.addIssue({ code: 'custom', path: ['accent_letters'], message: `"${w.accent_letters}" is not in the name "${w.name}"` });
    if (w.settings.pages.with_me && !w.with_me) ctx.addIssue({ code: 'custom', path: ['with_me'], message: 'the page is switched on, and it has no words' });
  });
export type Words = z.infer<typeof WordsFile>;

/** What must not turn up anywhere while the site speaks as "we". The build reads every file it made for it. */
export const OWNER = /nachi|unbidden/i;
/** On the site's own pages, talk of consulting too. A project may need the word: a market lists Tata Consultancy Services. */
export const PERSONAL = new RegExp(`${OWNER.source}|consult`, 'i');

/** The owner may agree to one such name in the workers.dev address. It is let through there and nowhere else. */
export const withoutAddressName = (text: string, name: string) => (name ? text.replaceAll(`${name}.workers.dev`, 'workers.dev') : text);

const LATER = ['project', 'visitor', 'email'];
const capital = (s: string) => s.replace(/^./, (c) => c.toUpperCase());
/** Fills the names in, everywhere in the file. Throws on a name nobody knows. */
export function fill(raw: unknown): unknown {
  const { name, thing } = (raw ?? {}) as { name?: string; thing?: { one?: string; many?: string } };
  const known: Record<string, string | undefined> = { name, thing: thing?.one, things: thing?.many, Thing: thing?.one && capital(thing.one), Things: thing?.many && capital(thing.many) };
  const walk = (v: unknown): unknown => {
    if (typeof v === 'string')
      return v.replace(/\{(\w+)\}/g, (all, key: string) => {
        if (known[key] === undefined && !LATER.includes(key)) throw new Error(`"${all}" in "${v}" is not a name that can be filled in`);
        return known[key] ?? all;
      });
    if (Array.isArray(v)) return v.map(walk);
    return v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, walk(x)])) : v;
  };
  return walk(raw);
}
