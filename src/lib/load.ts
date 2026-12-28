import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { parse } from 'yaml';
import { z } from 'zod';
import { ChartFile, Floor, RoomFile, SiteFile, Theme } from './schema.ts';
import { fill, PERSONAL, withoutAddressName, WordsFile } from './words.ts';
import { resolvePair, type Pair } from './paint.ts';

export type Project = RoomFile & {
  colours: Pair;
  sectionId: string;
  sectionName: string;
  /** Where the Stage loads from now, or null while the copy has no address yet. */
  src: string | null;
};

export class DataError extends Error {}

function read<T extends z.ZodType>(path: string, schema: T, prepare = (raw: unknown) => raw): z.infer<T> {
  let raw: unknown;
  try {
    raw = prepare(parse(readFileSync(path, 'utf8')));
  } catch (e) {
    throw new DataError(`${path}: ${(e as Error).message}`);
  }
  const r = schema.safeParse(raw);
  if (!r.success) throw new DataError(`${path}\n${r.error.issues.map((i) => `  ${i.path.join('.') || 'file'}: ${i.message}`).join('\n')}`);
  return r.data;
}

/** A link to a project inside a line of the words: [words](project-id). */
export const LINK = /\[([^\]]+)\]\(([a-z0-9-]+)\)/g;

type Env = Record<string, string | undefined>;

/**
 * Reads every data file and checks it. `COPY_<ID>` in the environment replaces a project's address,
 * which is how a copy running on this machine is shown before the site has a Cloudflare account.
 * `EXTRA_ROOMS` adds a second folder of project files, for tests. `WORDS` picks another words file for one build, and
 * `WORDS_DIR` is a second folder to look for it in. `SITE_ADDRESS` stands in for the site's address.
 */
export function loadAll(root = process.cwd(), env: Env = process.env) {
  const at = (...p: string[]) => join(root, ...p);
  const site = read(at('site.yaml'), SiteFile);
  if (env.WORDS) site.words = env.WORDS;
  const wordsPath = [at('words'), ...(env.WORDS_DIR ? [env.WORDS_DIR] : [])].map((d) => join(d, `${site.words}.yaml`)).find(existsSync);
  if (!wordsPath) throw new DataError(`site.yaml: words/${site.words}.yaml does not exist here. README, "The words", says where the other files are kept`);
  const words = read(wordsPath, WordsFile, fill);
  const address = env.SITE_ADDRESS?.replace(/\/$/, '') ?? (site.address || (site.workers_dev ? `https://plaiground.${site.workers_dev}.workers.dev` : ''));
  if (words.voice === 'we' && PERSONAL.test(withoutAddressName(`${site.workers_dev}.workers.dev ${address}`, site.address_shows))) throw new DataError(`site.yaml: visitors would see a personal name in the address ${address}`);
  const chart = read(at('paint.yaml'), ChartFile);
  const floors = read(at('floors.yaml'), z.array(Floor));
  const themes = read(at('themes.yaml'), z.array(Theme)).map((t) => ({ ...t, name: words.grid.names[t.id] ?? t.name }));

  const dirs = [at('rooms'), ...(env.EXTRA_ROOMS ? [env.EXTRA_ROOMS] : [])];
  const spare = Object.keys(chart.colours);
  const projects: Project[] = [];
  for (const dir of dirs) {
    for (const name of readdirSync(dir).filter((f) => f.endsWith('.yaml')).sort()) {
      const path = join(dir, name);
      const room = read(path, RoomFile);
      const fail = (m: string) => { throw new DataError(`${path}: ${m}`); };
      if (`${room.id}.yaml` !== name) fail(`the id is "${room.id}", so the file should be ${room.id}.yaml`);
      if (projects.some((p) => p.id === room.id)) fail(`the id "${room.id}" is used twice`);
      const floor = floors.find((f) => f.id === room.floor) ?? fail(`floor "${room.floor}" is not in floors.yaml`)!;
      const theme = themes.find((t) => t.id === room.theme);
      if (room.theme && !theme) fail(`theme "${room.theme}" is not in themes.yaml`);
      for (const [folder, file] of [['posters', room.poster], ['loops', room.loop], ...(room.shots ?? []).map((s) => ['posters', s])] as const)
        if (file && !existsSync(at(folder!, file)) && !existsSync(join(dir, file))) fail(`${folder}/${file} does not exist`);
      let colours: Pair;
      try {
        colours = resolvePair(chart, room.paint ?? [spare[projects.length % spare.length]!, 'ivory'], room.id);
      } catch (e) {
        throw new DataError(`${path}: ${(e as Error).message}`);
      }
      const override = env[`COPY_${room.id.toUpperCase().replaceAll('-', '_')}`];
      const address = room.entry?.includes('{account}') ? (site.workers_dev ? room.entry.replace('{account}', site.workers_dev) : null) : (room.entry ?? null);
      projects.push({ ...room, colours, sectionId: theme?.id ?? floor!.id, sectionName: theme?.name ?? floor!.name, src: override ?? address });
    }
  }
  const byId = new Map(projects.map((p) => [p.id, p]));
  const lines = [...words.about.text, ...words.about.facts.flatMap((f) => ('text' in f ? f.text : []))];
  for (const id of [...words.offer.cards.flatMap((c) => c.proof ?? []), ...lines.flatMap((t) => [...t.matchAll(LINK)].map((m) => m[2]!))])
    if (!byId.has(id)) throw new DataError(`${wordsPath}: "${id}" is not a project`);

  const order = [...themes.map((t) => t.id), ...floors.map((f) => f.id)];
  projects.sort((a, b) => order.indexOf(a.sectionId) - order.indexOf(b.sectionId) || (a.featured ?? 99) - (b.featured ?? 99) || a.title.localeCompare(b.title));
  const shown = projects.filter((p) => p.status === 'live' || p.status === 'building');
  const sections = [...new Set(shown.map((p) => p.sectionId))].map((id) => {
    const list = shown.filter((p) => p.sectionId === id);
    return { id, name: list[0]!.sectionName, projects: list };
  });
  const slider = [...shown].sort((a, b) => (a.featured ?? 99) - (b.featured ?? 99) || a.title.localeCompare(b.title));
  /** The grid on Home: a cell for each section or skill, and the projects in it. */
  const soon = words.grid.soon;
  const section = words.grid.by === 'section';
  const named = section
    ? [...themes, ...sections.filter((s) => !themes.some((t) => t.id === s.id))].map((s) => ({ name: s.name, note: soon[s.id], projects: slider.filter((p) => p.sectionId === s.id) }))
    : [...new Set([...slider.flatMap((p) => p.skills ?? []), ...Object.keys(soon)])].map((name) => ({ name, note: soon[name], projects: slider.filter((p) => p.skills?.includes(name)) }));
  const grid = named.filter((c) => c.projects.length || c.note);
  /** The small labels on a project. */
  const tags = (p: Project) => (section ? [p.sectionName] : (p.skills ?? []));
  return {
    site, words, address, chart, floors, themes, projects, sections, slider, grid, tags,
    planned: projects.filter((p) => p.status === 'planned'),
    archive: projects.filter((p) => p.status === 'retired'),
    /** Planned work has no page of its own. */
    paged: projects.filter((p) => p.status !== 'planned'),
  };
}
export type SiteData = ReturnType<typeof loadAll>;
