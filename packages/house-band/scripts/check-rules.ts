/**
 * The band's build rules. They run before every build and stop it on a break.
 *
 * 1. One number, one track: no maths function that browsers may round differently, no random numbers, no clock.
 * 2. The composer, the styles and the instruments are plain code with nothing from a browser or from Node in them.
 * 3. The composer never reaches for the instruments, so the lift's miniature can load it alone.
 */
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

/** The parts of Math that the language defines exactly. */
const EXACT = new Set(['abs', 'ceil', 'floor', 'round', 'trunc', 'sign', 'min', 'max', 'sqrt', 'imul', 'clz32', 'fround', 'PI', 'SQRT1_2', 'SQRT2']);
const BANNED = new Set(['Date', 'performance', 'crypto', 'Temporal', 'Intl', 'globalThis', 'window', 'self', 'document', 'navigator', 'process',
  'require', 'eval', 'Function', 'setTimeout', 'setInterval', 'requestAnimationFrame', 'fetch', 'AudioContext', 'console']);
/** Each pure folder, and the folders it may import from. */
const MAY_IMPORT: Record<string, string[]> = { core: ['core'], styles: ['core', 'styles'], synth: ['core', 'styles', 'synth'] };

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
      && !(ts.isNumericLiteral(node.left) && ts.isNumericLiteral(node.right))) say(node, 'uses **, which browsers may round differently. Use exp2 from core/maths.ts');
    if (ts.isIdentifier(node)) {
      const p = node.parent, member = (ts.isPropertyAccessExpression(p) || ts.isPropertyAssignment(p) || ts.isPropertySignature(p)) && p.name === node;
      if (!member && BANNED.has(node.text)) say(node, `uses ${node.text}, and nothing from the device may enter the music`);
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
export function checkAll(root = resolve(dirname(fileURLToPath(import.meta.url)), '..')): string[] {
  return Object.keys(MAY_IMPORT).map((f) => join(root, f)).filter((f) => existsSync(f)).flatMap(walk).filter((f) => f.endsWith('.ts'))
    .flatMap((f) => checkFile(relative(root, f).replaceAll('\\', '/'), readFileSync(f, 'utf8')));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const problems = checkAll();
  if (problems.length) { console.error(problems.join('\n')); process.exit(1); }
  console.log('The band keeps its rules.');
}
