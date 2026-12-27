/** Turns `core/kernel.wat` into the bytes that the room loads. `npm run kernel` writes them, and a test compares them. */
import { readFileSync, writeFileSync } from 'node:fs';
import wabt from 'wabt';

export async function kernelText(): Promise<string> {
  const { parseWat } = await wabt(), made = parseWat('kernel.wat', readFileSync(new URL('../core/kernel.wat', import.meta.url), 'utf8'), { simd: true }).toBinary({}).buffer;
  return `/** \`core/kernel.wat\` as ${made.length} bytes, in base64. Written by \`scripts/build-kernel.ts\`. */\nexport const KERNEL = '${Buffer.from(made).toString('base64url')}';\n`;
}
if (import.meta.main) { const text = await kernelText(); writeFileSync(new URL('../core/kernel-bytes.ts', import.meta.url), text); console.log(text.split('\n')[0]); }
