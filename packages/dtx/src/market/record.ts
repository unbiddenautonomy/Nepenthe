import { GhostRecord, RULESET } from '@nepenthe/market-core';

/**
 * The world that free play goes on in, from one session to the next. The record of its year is made from this name, so a new name needs a
 * new record. It was picked among forty for an ordinary year: up by about an eighth, with a fall of a tenth on the way.
 */
export const FREE_WORLD = 'open 36';
/** Where the files of the record are read from. */
export type Reads = (name: string) => Promise<Uint8Array>;

/** Reads files that lie beside the page. Each is bytes written as text. */
export const beside = (folder: string): Reads => async (name) => {
  const answer = await fetch(`${folder}${name}.json`);
  if (!answer.ok) throw new Error(`There is no ${name}`);
  const text = atob(await answer.json() as string), bytes = new Uint8Array(text.length);
  for (let i = 0; i < bytes.length; i++) bytes[i] = text.charCodeAt(i);
  return bytes;
};

/** The days of a world as they were traded, and its minutes fetched as somebody asks for them. */
export class Archive {
  readonly record: GhostRecord;
  private readonly reads: Reads;
  private readonly coming = new Map<string, Promise<void>>();
  constructor(record: GhostRecord, reads: Reads) { this.record = record; this.reads = reads; }

  /** Opens the record of a world. Without one, or with one of other rules, the past is drawn. */
  static async open(seed: string, reads: Reads): Promise<Archive | undefined> {
    try {
      const record = new GhostRecord(await reads('days'));
      return record.seed === seed && record.ruleset === RULESET ? new Archive(record, reads) : undefined;
    } catch { return undefined; }
  }

  /** Brings what is missing of a company's minutes, or nothing when all of it is here. A file that does not come is not asked for again, and its days are drawn. */
  fetch(company: number, before: string, sessions: number): Promise<unknown> | undefined {
    const names = this.record.missing(company, before, sessions).filter((n) => !this.failed.has(n));
    return names.length ? Promise.all(names.map((name) => {
      const known = this.coming.get(name) ?? this.reads(name).then((bytes) => { this.record.add(name, bytes); }).catch(() => { this.failed.add(name); }).finally(() => { this.coming.delete(name); });
      this.coming.set(name, known);
      return known;
    })) : undefined;
  }
  private readonly failed = new Set<string>();
}
