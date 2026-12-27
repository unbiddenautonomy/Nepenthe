import { say } from './fill.ts';
import type { Words } from './words.ts';

export interface GuideReply {
  text: string;
  links?: { label: string; href: string }[] | undefined;
  /** A project id to open. */
  open?: string | undefined;
}
export interface Guide {
  answer(question: string, where: { page: string; projectId?: string }): Promise<GuideReply>;
}
/** The part of a project the guide needs, small enough to send to the browser. */
export type GuideProject = { id: string; title: string; plain: string; section: string; try: string; status: string; words?: string };

/** The part of the words the guide needs. */
export type GuideWords = Words['guide'] & { all: string; with_me?: string | undefined };
export const guideWords = (w: Words): GuideWords => ({ ...w.guide, all: w.nav.all, with_me: w.settings.pages.with_me ? w.with_me?.link : undefined });

const clean = (s: string) => ` ${s.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, ' ').trim()} `;
const SKIP = new Set('a an and are can do does for have how i in is it me my of on one or show the there this to what where which with you your open play find see something anything any'.split(' '));

/** Answers from a written list and the project files. The model fills the same interface later. */
export class ScriptedGuide implements Guide {
  readonly words: GuideWords;
  readonly projects: readonly GuideProject[];
  constructor(words: GuideWords, projects: readonly GuideProject[]) {
    this.words = words;
    this.projects = projects;
  }
  async answer(question: string, where: { page: string; projectId?: string }): Promise<GuideReply> {
    const q = clean(question);
    if (!q.trim()) return { text: this.words.empty };
    const named = this.projects.find((p) => q.includes(clean(p.title)) || q.replaceAll(' ', '').includes(clean(p.title).replaceAll(' ', '')));
    const written = this.words.answers.find((a) => a.words.some((w) => q.includes(clean(w))));
    if (named && /\b(brief|like|similar)\b/.test(q))
      return { text: say(this.words.like, { project: named.title }), links: [{ label: this.words.note, href: `/p/${named.id}` }] };
    if (named) return this.describe(named);
    if (written) return { text: written.text, links: [this.link(written.link)] };
    const words = q.trim().split(' ').filter((w) => w.length > 2 && !SKIP.has(w)).map((w) => w.replace(/(ies|s)$/, ''));
    const hits = this.projects
      .map((p) => ({ p, n: words.filter((w) => clean(`${p.title} ${p.plain} ${p.section} ${p.try} ${p.words ?? ''}`).includes(w)).length }))
      .filter((h) => h.n > 0)
      .sort((a, b) => b.n - a.n);
    if (hits.length === 1) return this.describe(hits[0]!.p);
    if (hits.length) return { text: 'These are the closest.', links: hits.slice(0, 4).map(({ p }) => ({ label: `${p.title}: ${p.plain}`, href: `/p/${p.id}` })) };
    if (where.projectId && /\b(built|build|work|stack|runs)\b/.test(q)) return { text: 'Turn this page over to see how it is built.', links: [{ label: 'The back', href: `/p/${where.projectId}#back` }] };
    return { text: this.words.none, links: [this.link('contact'), this.link('things')] };
  }
  private link(to: Words['guide']['answers'][number]['link']) {
    if (to === 'with_me' && this.words.with_me) return { label: this.words.with_me, href: '/with-me' };
    return to === 'things' ? { label: this.words.all, href: '/work' } : { label: this.words.note, href: '/#contact' };
  }
  private describe(p: GuideProject): GuideReply {
    const live = p.status === 'live' || p.status === 'retired';
    return { text: `${p.title}. ${p.plain}. ${live ? p.try : 'It is still being built.'}`, links: [{ label: live ? 'Open it' : 'Its page', href: `/p/${p.id}` }], open: live ? p.id : undefined };
  }
}
