/** The graded forecast's files, as the daily job left them in the store. While there is no store, the page uses the copy that was built into the site. */
import places from '../packages/graded-forecast/places.json' with { type: 'json' };

export interface Store { get(name: string, kind: 'stream'): Promise<ReadableStream | null> }

const LAYERS = ['temperature', 'east', 'north', 'rain'].flatMap((layer) => ['ai', 'physics'].map((model) => `map/${model}-${layer}.bin`));
/** Nothing else can be asked for, so the store never answers for a name that somebody made up. */
export const FILES: ReadonlySet<string> = new Set([
  ...['status', 'today', 'league', 'league-rain', 'failures', 'night', 'columns', 'others', 'trees', 'models', 'grove', 'workshop', 'forecast'].map((name) => `${name}.json`), 'workshop.bin', ...LAYERS, ...places.flatMap((p) => [`city/${p.id}.bin`, `others/${p.id}.bin`])]);

const PATH = '/api/forecast/file/';

export async function forecast(request: Request, store: Store | undefined): Promise<Response> {
  const plain = { 'x-content-type-options': 'nosniff', 'referrer-policy': 'same-origin' };
  const no = (error: string, status: number) => Response.json({ error }, { status, headers: { ...plain, 'cache-control': 'no-store' } });
  if (request.method !== 'GET') return no('These files can only be read.', 405);
  const name = new URL(request.url).pathname.slice(PATH.length);
  const body = FILES.has(name) && store ? await store.get(name, 'stream') : null;
  if (!body) return no('There is no such file.', 404);
  // They change three times a day. Five minutes in the visitor's browser spares the store most of its reads.
  return new Response(body, { headers: { ...plain, 'cache-control': 'public, max-age=300', 'content-type': name.endsWith('.json') ? 'application/json; charset=utf-8' : 'application/octet-stream' } });
}
