/**
 * Where the page gets its files: the site's store, which the daily job fills, or else the copy that was built into the site.
 * The room's setting can ask for the copy at once. One file decides for all of them, so that the page never puts a new forecast beside an old league.
 */
export type From = 'store' | 'copy';
export const PLACES_TO_LOOK: Record<From, string> = { store: '/api/forecast/file/', /** Beside the page. */ copy: 'data/' };
const DECIDES = 'today.json';

export interface Files {
  from: From;
  json: <T>(name: string) => Promise<T>;
  /** A `.bin` file, unpacked. The job compresses these itself. */
  bytes: (name: string) => Promise<ArrayBuffer>;
}

type Get = (path: string) => Promise<Response>;

export async function openFiles(first: From = 'store', get: Get = (path) => fetch(path)): Promise<Files> {
  const there = first === 'copy' ? null : await get(PLACES_TO_LOOK.store + DECIDES).then((r) => (r.ok && r.headers.get('content-type')?.includes('json') ? r : null), () => null);
  const from: From = there ? 'store' : 'copy';
  // What decided is not asked for twice.
  const kept = new Map<string, Promise<Response>>(there ? [[DECIDES, Promise.resolve(there)]] : []);
  const read = async (name: string) => {
    const had = kept.get(name);
    kept.delete(name);
    const answer = await (had ?? get(PLACES_TO_LOOK[from] + name));
    if (!answer.ok) throw new Error(`${name} could not be loaded.`);
    return answer;
  };
  return {
    from,
    json: async <T>(name: string) => (await read(name)).json() as Promise<T>,
    bytes: async (name) => new Response((await read(name)).body!.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer(),
  };
}
