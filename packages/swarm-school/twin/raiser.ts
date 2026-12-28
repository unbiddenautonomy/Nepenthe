/** A thread that teaches bodies which evolve, one after the other. The wall starts a few of these, and nothing else on the page needs them. */
import type { Setup } from '../core/engine.ts';
import { raise, type Raised } from './raise.ts';

/** What the thread is asked. It answers each with what came of it, in the same order. */
export interface Lesson { setup: Setup; generations: number }
const lanes = (async () => { try { return await WebAssembly.compile(await (await fetch(new URL('./lanes.wasm', import.meta.url))).arrayBuffer()); } catch { return null; } })();
addEventListener('message', async ({ data: { setup, generations } }: MessageEvent<Lesson>) => { const raised: Raised = await raise(setup, generations, await lanes); postMessage(raised); });
