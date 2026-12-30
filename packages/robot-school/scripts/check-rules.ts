/**
 * The room's build rules, after Swarm school's. They run before every build and stop it on a break.
 *
 * 1. An episode depends on its layout, its seed and its moves alone: no clock, no unseeded random numbers, and no
 *    maths function that two devices may round differently.
 * 2. `core/` is plain code with nothing from a browser or from Node, so that the page, the scorer and the tests run
 *    the same lines. Only the kernel may name WebAssembly.
 * 3. A command that teaches, tunes or chooses never reads the test's layouts: `core/spec.ts` holds `mayTune`, and each
 *    such command must call it.
 */
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

/** The parts of Math that the language defines exactly. */
const EXACT = new Set(['abs', 'ceil', 'floor', 'round', 'trunc', 'sign', 'min', 'max', 'sqrt', 'imul', 'clz32', 'fround', 'PI', 'SQRT1_2', 'SQRT2']);
const BANNED = new Set(['Date', 'performance', 'crypto', 'Temporal', 'Intl', 'globalThis', 'window', 'self', 'document', 'navigator', 'process',
  'require', 'eval', 'Function', 'setTimeout', 'setInterval', 'requestAnimationFrame', 'fetch', 'console', 'postMessage']);
/** Each pure folder, and the folders it may import from. */
const MAY_IMPORT: Record<string, string[]> = { core: ['core'] };
/** The commands that teach, tune or choose, from the repository's root. */
const TUNERS: readonly string[] = ['tools/robot/make-demos.ts', 'tools/robot/demos-to-rows.ts', 'tools/robot/score.ts', 'tools/robot/make-feast.ts'];

export function checkFile(name: string, text: string): string[] {
  const source = ts.createSourceFile(name, text, ts.ScriptTarget.Latest, true), problems: string[] = [];
  const say = (node: ts.Node, what: string) => problems.push(`${name}:${source.getLineAndCharacterOfPosition(node.getStart()).line + 1} ${what}`);
  const folder = name.split('/')[0]!;
  const visit = (node: ts.Node): void => {
    if ((ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) && node.moduleSpecifier && ts.isStringLiteral(node.moduleSpecifier)) {
      const from = node.moduleSpecifier.text, target = from.startsWith('.') ? join(dirname(name), from).replaceAll('\\', '/').split('/')[0]! : from;
      if (!MAY_IMPORT[folder]?.includes(target)) say(node, `imports ${from}, and ${folder}/ may only import from ${MAY_IMPORT[folder]?.join('/, ')}/`);
    }
    if (ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword) say(node, 'imports at run time, which these rules cannot follow');
    if (ts.isBinaryExpression(node) && [ts.SyntaxKind.AsteriskAsteriskToken, ts.SyntaxKind.AsteriskAsteriskEqualsToken].includes(node.operatorToken.kind)
      && !(ts.isNumericLiteral(node.left) && ts.isNumericLiteral(node.right))) say(node, 'uses **, which browsers may round differently. Multiply instead');
    if (ts.isIdentifier(node)) {
      const p = node.parent, member = (ts.isPropertyAccessExpression(p) || ts.isPropertyAssignment(p) || ts.isPropertySignature(p) || ts.isMethodSignature(p)) && p.name === node;
      if (!member && BANNED.has(node.text)) say(node, `uses ${node.text}, and nothing from the device may enter an episode`);
      if (!member && node.text === 'WebAssembly' && name !== 'core/kernel.ts') say(node, 'names WebAssembly, which only core/kernel.ts may');
      if (!member && node.text === 'Math') {
        const used = ts.isPropertyAccessExpression(p) && p.expression === node ? p.name.text : undefined;
        if (!used) say(node, 'uses Math without naming one of its functions directly');
        else if (!EXACT.has(used)) say(node, `uses Math.${used}, which ${used === 'random' ? 'is not seeded' : 'browsers may round differently. Use core/maths.ts'}`);
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return problems;
}

const walk = (dir: string): string[] => readdirSync(dir).flatMap((f) => { const path = join(dir, f); return statSync(path).isDirectory() ? walk(path) : [path]; });
export function checkTuner(name: string, text: string): string[] {
  return /\bmayTune\(|\(mayTune\)/.test(text) ? [] : [`${name} teaches, tunes or chooses, and does not pass its layouts through mayTune`];
}
export function checkAll(root = resolve(dirname(fileURLToPath(import.meta.url)), '..')): string[] {
  return [...Object.keys(MAY_IMPORT).map((f) => join(root, f)).filter((f) => existsSync(f)).flatMap(walk).filter((f) => f.endsWith('.ts'))
    .flatMap((f) => checkFile(relative(root, f).replaceAll('\\', '/'), readFileSync(f, 'utf8'))),
  ...TUNERS.flatMap((f) => checkTuner(f, readFileSync(join(root, '../..', f), 'utf8')))];
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const problems = checkAll();
  if (problems.length) { console.error(problems.join('\n')); process.exit(1); }
  console.log('The room keeps its rules.');
}
