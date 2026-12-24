/**
 * Trains the embedding reader's head and writes its files. Usage: node tools/train-reader.ts
 * Behind a proxy, set NODE_USE_ENV_PROXY=1 for the first run, which downloads the model.
 */
import { writeFileSync } from 'node:fs';
import { TICKERS } from '@nepenthe/market-core';
import type { HeadFile } from '../reader/head.ts';
import { MODEL } from '../reader/model.ts';
import { ROOMS, unnamed } from '../reader/rooms.ts';
import { training } from './data.ts';
import { embedder } from './embed.ts';
import { accuracy, crossCheck, fit } from './fit.ts';

const embed = await embedder(), examples = training(), vectors = await embed(examples.map((e) => unnamed(e.text)));
const rows = examples.map((e, i) => ({ vector: vectors[i]!, label: e.label }));
const tried = [3e-3, 1e-3, 3e-4, 1e-4].map((keep) => ({ keep, score: crossCheck(rows, keep) }));
for (const t of tried) console.log(`pull ${t.keep}: ${(100 * t.score).toFixed(1)}% on headlines it had not seen`);
const { keep } = tried.reduce((a, b) => (b.score > a.score ? b : a)), weights = fit(rows, keep);
console.log(`Chose ${keep}. The head gets ${(100 * accuracy(rows, weights)).toFixed(1)}% of its own ${rows.length} training headlines.`);

const text = (v: Float32Array) => Buffer.from(v.buffer, v.byteOffset, v.byteLength).toString('base64');
const about = await embed(TICKERS.map((t) => ROOMS[t.id].about));
const file: HeadFile = { model: MODEL.name, revision: MODEL.revision, dtype: MODEL.dtype, weights: text(weights), rooms: Object.fromEntries(TICKERS.map((t, i) => [t.id, text(about[i]!)])) as HeadFile['rooms'] };
writeFileSync(new URL('../reader/head.json', import.meta.url), `${JSON.stringify(file)}\n`);

// One byte a number, for Why and the meaning map. The lines sit beside it in the same order.
const bytes = new Int8Array(vectors.length * MODEL.size);
vectors.forEach((v, i) => v.forEach((x, j) => { bytes[i * MODEL.size + j] = Math.max(-127, Math.min(127, Math.round(x * 127 / 0.35))); }));
writeFileSync(new URL('../reader/neighbours.bin', import.meta.url), bytes);
writeFileSync(new URL('../reader/neighbours.json', import.meta.url), `${JSON.stringify(examples.map((e) => [e.text, e.ticker, e.label]))}\n`);
