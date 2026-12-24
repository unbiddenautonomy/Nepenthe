import { env, pipeline } from '@huggingface/transformers';
import { MODEL } from '../reader/model.ts';

/** Embeds lines with the same 8-bit file the browser downloads, one at a time, as the browser will. */
export async function embedder(): Promise<(texts: string[]) => Promise<Float32Array[]>> {
  env.cacheDir = new URL('../.model/', import.meta.url).pathname;
  const run = await pipeline('feature-extraction', MODEL.name, { revision: MODEL.revision, dtype: MODEL.dtype });
  return async (texts) => {
    const out: Float32Array[] = [];
    // Padding a batch changes an 8-bit model's last digits, so nothing is batched.
    for (const text of texts) out.push(Float32Array.from((await run(text, { pooling: 'mean', normalize: true })).data as Float32Array));
    return out;
  };
}
