import { z } from 'zod';

const id = z.string().regex(/^[a-z0-9][a-z0-9-]*$/, 'use lower-case letters, digits and hyphens');
const file = z.string().regex(/^[\w-]+\.(webp|png|jpg|mp4|webm)$/, 'a file name such as rangrez.webp');

/** One project. The contract is only ever added to. See README, "The project file". */
export const RoomFile = z
  .strictObject({
    // shared by both modes
    id,
    title: z.string().min(1),
    plain: z.string().max(60).optional(),
    /** One or two sentences, where there is more room than for `plain`. */
    about: z.string().max(140).optional(),
    floor: z.string(),
    size: z.enum(['s', 'm', 'l']),
    status: z.enum(['live', 'building', 'planned', 'retired']),
    level: z.union([z.literal(0), z.literal(1), z.literal(2), z.literal(3)]),
    way: z.enum(['frame', 'copy', 'demo', 'standin', 'native']),
    entry: z.string().regex(/^(https:\/\/|\/play\/)/, 'an https address, or a path under /play/').optional(),
    pin: z.strictObject({ repo: z.string().regex(/^[\w.-]+\/[\w.-]+$/), commit: z.string().regex(/^[0-9a-f]{40}$/) }).optional(),
    package: z.string().optional(),
    poster: file,
    loop: file.optional(),
    /** The poster is a stand-in, so the site draws a cover with the title on it. */
    blank: z.boolean().optional(),
    shots: z.array(file).optional(),
    paint: z.tuple([z.string(), z.string()]).optional(),
    /** Title width (75 to 100) and weight (200 to 800) in the signage typeface. */
    face: z.tuple([z.number().min(75).max(100), z.number().min(200).max(800)]).optional(),
    try: z.string().max(80),
    why: z.string().max(120),
    client_line: z.string().max(140).optional(),
    signals: z.array(z.string()).optional(),
    controls: z.array(z.string()).optional(),
    shipped: z.iso.date().optional(),
    back: z
      .strictObject({
        runs_on: z.string().optional(),
        monthly_cost_usd: z.number().min(0).optional(),
        tests: z.number().int().optional(),
        notes: z.string().optional(),
        /** What was checked, in words, when a count would say little. */
        proof: z.string().optional(),
        /** The drawing on the back: boxes, and which one feeds which. */
        flow: z
          .strictObject({
            nodes: z.array(z.strictObject({ id, label: z.string().max(18), note: z.string().max(20).optional() })).min(2).max(8),
            links: z.array(z.union([z.tuple([id, id]), z.tuple([id, id, z.string().max(18)])])),
          })
          .optional(),
      })
      .optional(),
    // read only by the House
    room: z.string(),
    order: z.number().optional(),
    // read only by the site
    theme: z.string().optional(),
    /** The fields it uses. Each one becomes a cell in the skills grid. */
    skills: z.array(z.string().max(28)).optional(),
    featured: z.number().int().min(1).optional(),
    /** Other words people use for it. Search finds it by them, and so does the glass on Home that reads handwriting. */
    also: z.array(z.string().regex(/^[a-z0-9]+$/, 'one word, in lower-case letters')).optional(),
  })
  .superRefine((r, ctx) => {
    const need = (ok: unknown, message: string) => ok || ctx.addIssue({ code: 'custom', message });
    if (r.status === 'live') need(r.entry, 'a live project needs an entry');
    if (['copy', 'demo', 'standin'].includes(r.way)) need(r.pin, `way "${r.way}" needs a pin`);
    if (r.way === 'native') need(r.package, 'way "native" needs a package');
    if (r.way !== 'copy' && r.way !== 'native') need(!r.entry?.startsWith('/'), 'only a copy or a native room lives under /play/');
    for (const [a, b] of r.back?.flow?.links ?? []) {
      const known = r.back!.flow!.nodes.map((n) => n.id);
      need(known.includes(a) && known.includes(b), `the drawing links ${a} to ${b}, and one of them is missing`);
    }
  });
export type RoomFile = z.infer<typeof RoomFile>;

export const Floor = z.strictObject({ id, name: z.string(), kind: z.enum(['roof', 'upper', 'street', 'basement']) });
export const Theme = z.strictObject({ id, name: z.string() });
const hex = z.string().regex(/^#[0-9A-Fa-f]{6}$/);
export const ChartFile = z.strictObject({
  structure: z.strictObject({ plaster: hex, ink: hex, brass: hex }),
  colours: z.record(z.string(), hex),
});
export const SiteFile = z.strictObject({
  /** The file in words/ that the site speaks with. */
  words: z.string().regex(/^[a-z0-9-]+$/, 'the name of a file in words/, without .yaml'),
  house: z.boolean(),
  workers_dev: z.string().regex(/^[a-z0-9-]*$/),
  /** A name that may show in the workers.dev address and nowhere else. */
  address_shows: z.string().regex(/^[a-z0-9-]*$/).default(''),
  /** The site's own domain. Empty: its workers.dev address. */
  address: z.string().regex(/^(https:\/\/[a-z0-9.-]+)?$/, 'https:// and a domain, with nothing after it'),
});
