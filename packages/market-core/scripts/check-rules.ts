/**
 * The build rules of the market core. Run before every build, and stops it on a break.
 *
 * 1. One day, one result: no approximated maths, no random function, no clock, nothing that varies by device.
 * 2. Public and hidden are different types: only the ghost and the day writer (and tests) may import the hidden
 *    state, and signals, models and strategies may import nothing that leads to it.
 * 3. The rulebook is data: no hour, date or month of the market's is written in code.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

/** The parts of Math the language defines exactly. */
const EXACT = new Set(['abs', 'ceil', 'floor', 'round', 'trunc', 'sign', 'min', 'max', 'sqrt', 'imul', 'clz32', 'fround',
  'E', 'LN10', 'LN2', 'LOG10E', 'LOG2E', 'PI', 'SQRT1_2', 'SQRT2']);
const BANNED = new Set(['Date', 'performance', 'crypto', 'Temporal', 'Intl', 'globalThis', 'window', 'self', 'navigator', 'process',
  'require', 'eval', 'Function', 'setTimeout', 'setInterval', 'queueMicrotask', 'requestAnimationFrame', 'fetch']);
const BANNED_MEMBERS = new Set(['toLocaleString', 'toLocaleUpperCase', 'toLocaleLowerCase', 'localeCompare']);

const WHEN = /^(\d\d:\d\d|\d{4}-\d\d(-\d\d)?)$/;

/** Files that hold or hand out hidden state, and the only files in src that may import each. */
const HIDDEN: Record<string, string[]> = {
  'hidden.ts': ['ghost.ts', 'day-writer.ts'],
  'internal.ts': ['hidden.ts', 'day.ts', 'ghost.ts', 'xray.ts'],
  // The truth has an entry of its own, so whoever wants it asks for it by name, and nobody comes upon it.
  'xray.ts': [],
};
/** Folders that see only what a visitor sees, and what they may import from the rest of the package. */
const PUBLIC_ONLY = ['signals/', 'models/', 'strategies/'];
const PUBLIC_IMPORTS = new Set(['public.ts', 'units.ts', 'maths.ts', 'random.ts']);

export function checkFile(name: string, text: string): string[] {
  const source = ts.createSourceFile(name, text, ts.ScriptTarget.Latest, true);
  const problems: string[] = [];
  const say = (node: ts.Node, what: string) =>
    problems.push(`${name}:${source.getLineAndCharacterOfPosition(node.getStart()).line + 1} ${what}`);

  const checkImport = (node: ts.Node, spec: string) => {
    if (!spec.startsWith('.')) { say(node, `imports "${spec}", and the market core imports nothing from outside itself`); return; }
    const target = join(dirname(name), spec).replaceAll('\\', '/');
    const allowed = HIDDEN[target];
    if (allowed && !allowed.includes(name)) say(node, `imports ${target}, which holds hidden state`);
    const folder = PUBLIC_ONLY.find((f) => name.startsWith(f));
    if (folder && !PUBLIC_IMPORTS.has(target) && !PUBLIC_ONLY.some((f) => target.startsWith(f)))
      say(node, `imports ${target}, and ${folder} may read only the public view`);
  };

  const visit = (node: ts.Node): void => {
    if ((ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) && node.moduleSpecifier && ts.isStringLiteral(node.moduleSpecifier))
      checkImport(node, node.moduleSpecifier.text);
    if (ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword) say(node, 'imports at run time, which these rules cannot follow');
    if (ts.isImportTypeNode(node) && ts.isLiteralTypeNode(node.argument) && ts.isStringLiteral(node.argument.literal)) checkImport(node, node.argument.literal.text);
    if (ts.isBinaryExpression(node) && [ts.SyntaxKind.AsteriskAsteriskToken, ts.SyntaxKind.AsteriskAsteriskEqualsToken].includes(node.operatorToken.kind))
      say(node, 'uses **, which engines may approximate. Multiply, or use exp and ln from maths.ts');
    if (ts.isStringLiteralLike(node) && WHEN.test(node.text)) say(node, `writes ${node.text}, and hours and dates live in rulebook/`);
    if (ts.isIdentifier(node)) {
      const parent = node.parent;
      const isMemberName = (ts.isPropertyAccessExpression(parent) && parent.name === node)
        || ((ts.isPropertyAssignment(parent) || ts.isPropertySignature(parent) || ts.isMethodSignature(parent) || ts.isMethodDeclaration(parent)
          || ts.isPropertyDeclaration(parent)) && parent.name === node);
      if (isMemberName) { if (BANNED_MEMBERS.has(node.text)) say(node, `uses ${node.text}, which depends on the device's language`); }
      else if (BANNED.has(node.text)) say(node, `uses ${node.text}, and nothing from the device may enter the core`);
      else if (node.text === 'Math') {
        const member = ts.isPropertyAccessExpression(parent) && parent.expression === node ? parent.name.text : undefined;
        if (member === undefined) say(node, 'uses Math without naming one of its functions directly');
        else if (!EXACT.has(member)) say(node, `uses Math.${member}, which ${member === 'random' ? 'is not seeded' : 'engines may approximate'}`);
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return problems;
}

const walk = (dir: string): string[] => readdirSync(dir).flatMap((f) => {
  const path = join(dir, f);
  return statSync(path).isDirectory() ? walk(path) : [path];
});

export function checkAll(src = resolve(dirname(fileURLToPath(import.meta.url)), '../src')): string[] {
  return walk(src).filter((f) => f.endsWith('.ts')).flatMap((f) => checkFile(relative(src, f).replaceAll('\\', '/'), readFileSync(f, 'utf8')));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const problems = checkAll();
  if (problems.length) { console.error(problems.join('\n')); process.exit(1); }
  console.log('The market core keeps its rules.');
}
