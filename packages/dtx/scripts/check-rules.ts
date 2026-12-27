/**
 * The build rules of the desk. Run before every build, and stops it on a break.
 *
 * 1. Screens read only the two contracts. Nothing outside `src/market` imports the market core or anything in `src/market`.
 *    A thread may be started from there by its address, because only messages come back from it. Styles come from `look`.
 * 2. The contracts depend on nothing, so that another feed can be written against them alone.
 * 3. The truth of a day stays behind the session. Only `market/xray.ts` and its questions read it, and only the desk, which
 *    answers nothing of it before the session has ended, holds them.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const IMPORTS = /(?:\bfrom\s*|\bimport\s*\(?\s*)(['"])([^'"]+)\1/g;

/** Whatever leads to the truth of a day, and the only files that may import each. */
const TRUTH: Record<string, string[]> = { '@nepenthe/market-core/xray': ['market/xray.ts', 'market/guesses.ts'], 'market/xray.ts': ['market/desk.ts'], 'market/guesses.ts': ['market/xray.ts'] };

export function checkFile(name: string, text: string): string[] {
  return [...text.matchAll(IMPORTS)].flatMap(([, , spec]) => {
    const target = spec!.startsWith('.') ? join(dirname(name), spec!).replaceAll('\\', '/') : spec!, market = target.startsWith('market/') || target.startsWith('@nepenthe/market-core') || target.includes('packages/market-core') || (target.startsWith('../') && !/^\.\.\/look\/[\w-]+\.css$/.test(target));
    if (name.startsWith('contract/') && !target.startsWith('contract/')) return [`${name} imports ${spec}, and the contracts stand alone`];
    if (TRUTH[target] && !TRUTH[target].includes(name)) return [`${name} imports ${spec}, and the truth of a day stays behind the session`];
    if (/market-core\/src\//.test(target)) return [`${name} imports ${spec}, and the market core is read through its entries`];
    if (!name.startsWith('market/') && market) return [`${name} imports ${spec}, and screens read only the contracts`];
    return [];
  });
}

const walk = (dir: string): string[] => readdirSync(dir).flatMap((f) => { const path = join(dir, f); return statSync(path).isDirectory() ? walk(path) : [path]; });
export const checkAll = (src = resolve(dirname(fileURLToPath(import.meta.url)), '../src')): string[] =>
  walk(src).filter((f) => /\.tsx?$/.test(f)).flatMap((f) => checkFile(relative(src, f).replaceAll('\\', '/'), readFileSync(f, 'utf8')));

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const problems = checkAll();
  if (problems.length) { console.error(problems.join('\n')); process.exit(1); }
  console.log('The desk keeps its rules.');
}
