import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { again, back, fresh, note } from '../src/desk/history.ts';
import { add, beside, change, close, fit, GAP, isSplit, move, panesOf, place, resize, show, sizeOf, stacksOf, stackWith, type Node, type PaneAt, type Zone } from '../src/desk/layout.ts';
import { asMade, fromLink, read, renamed, toLink } from '../src/desk/saved.ts';
import { leastFor, SPACES, spaceAsMade, type Space } from '../src/desk/spaces.ts';
import { planned } from '../src/desk/charts.ts';

const BOX = { x: 0, y: 0, w: 1400, h: 800 }, pane = (id: string, kind = 'Q'): PaneAt => ({ id, kind, link: 1 }), trade = () => spaceAsMade(1, 'compact').root;
const ids = (n: Node | undefined) => panesOf(n).map((p) => p.id), kindIn = (n: Node, kind: string) => panesOf(n).find((p) => p.kind === kind)!;
/** The boxes fill the desk with nothing but the gaps between them, and none is under its least. */
function sound(root: Node, box = BOX): void {
  const { stacks, seams } = place(root, box, leastFor), area = [...stacks, ...seams].reduce((a, s) => a + s.box.w * s.box.h, 0);
  assert.equal(area, box.w * box.h);
  for (const { stack, box: b } of stacks) {
    assert.ok([b.x, b.y, b.w, b.h].every(Number.isInteger));
    for (const p of stack.panes) assert.ok(b.w >= leastFor(p).w - 1 && b.h >= leastFor(p).h - 1, `${p.kind} has ${b.w} by ${b.h}`);
  }
}
/** A split of splits that run the same way, or of one part, is a tree that grew instead of being tidied. */
const tidy = (n: Node): boolean => !isSplit(n) || (n.parts.length > 1 && n.parts.every((p) => tidy(p.node) && !(isSplit(p.node) && p.node.way === n.way)));

test('every workspace fills the desk, at every density and down to the narrowest laptop', () => {
  for (const density of ['comfortable', 'compact', 'pro'] as const) for (let at = 1; at <= SPACES.length; at++) for (const w of [1100, 1366, 1920, 2560]) sound(spaceAsMade(at, density).root, { ...BOX, w: w - 64, h: 700 });
});

test('panes set in pixels keep them, and the chart takes what is left', () => {
  const width = (w: number, kind: string) => place(trade(), { ...BOX, w }, leastFor).stacks.find((s) => s.stack.panes.some((p) => p.kind === kind))!.box.w;
  assert.deepEqual([width(1400, 'WL'), width(1800, 'WL'), width(1800, 'GP') - width(1400, 'GP')], [304, 304, 400]);
  assert.ok(width(800, 'WL') < 304 && width(800, 'GP') >= 300);
});

test('a pane can be put anywhere, and closing it gives the desk back as it was', () => {
  const root = trade(), chart = stackWith(root, kindIn(root, 'GP').id)!.id;
  for (const zone of ['middle', 'left', 'right', 'top', 'bottom'] as Zone[]) {
    const now = add(root, pane('new'), chart, zone), at = place(now, BOX, leastFor).stacks, mine = at.find((s) => s.stack.panes.some((p) => p.id === 'new'))!.box, its = at.find((s) => s.stack.id === chart)!.box;
    sound(now); assert.ok(tidy(now), zone);
    assert.ok({ middle: mine === its, left: mine.x < its.x, right: mine.x > its.x, top: mine.y < its.y, bottom: mine.y > its.y }[zone], zone);
    assert.deepEqual(ids(close(now, 'new')), ids(root));
  }
  assert.deepEqual(ids(add(undefined, pane('new'), 'none')), ['new']);
  assert.equal(close(add(undefined, pane('new'), 'none'), 'new'), undefined);
});

test('five hundred moves at random lose no pane, and leave a tidy tree', () => {
  let root = trade(), x = 7;
  const draw = (n: number) => (x = (x * 48_271) % 2_147_483_647) % n, all = ids(root).sort(), zones: Zone[] = ['middle', 'left', 'right', 'top', 'bottom'];
  for (let i = 0; i < 500; i++) {
    const stacks = stacksOf(root);
    root = move(root, all[draw(all.length)]!, stacks[draw(stacks.length)]!.id, zones[draw(5)]!, draw(3) ? undefined : draw(4), draw(2) ? undefined : 60 + draw(300));
    assert.ok(tidy(root));
    assert.deepEqual(ids(root).sort(), all);
    assert.ok(stacksOf(root).every((s) => s.at >= 0 && s.at < s.panes.length));
    const names = (n: Node): string[] => [n.id, ...(isSplit(n) ? n.parts.flatMap((p) => names(p.node)) : [])];
    assert.equal(new Set(names(root)).size, names(root).length);
  }
});

test('tabs move along their own stack and come to the front', () => {
  const root = trade(), s = stackWith(root, kindIn(root, 'ORD').id)!, [pos, ord, trd, funds, ...rest] = s.panes.map((p) => p.id) as [string, string, string, string, ...string[]];
  assert.deepEqual(ids(move(root, pos, s.id, 'middle', 3)).filter((id) => s.panes.some((p) => p.id === id)), [ord, trd, pos, funds, ...rest]);
  assert.deepEqual(ids(move(root, funds, s.id, 'middle', 0)).filter((id) => s.panes.some((p) => p.id === id)), [funds, pos, ord, trd, ...rest]);
  assert.equal(stackWith(show(root, trd), trd)!.at, 2);
  assert.equal(stackWith(close(show(root, trd), pos), trd)!.at, 1, 'the front tab stays in front when one before it closes');
  assert.equal(show(root, pos), root);
  assert.equal(panesOf(change(root, trd, { link: 3 })).find((p) => p.id === trd)!.link, 3);
});

test('a seam moves by what the mouse did, and stops at the least of either side', () => {
  const root = trade(), seam = place(root, BOX, leastFor).seams.find((s) => s.way === 'row')!, first = (n: Node) => place(n, BOX, leastFor).stacks[0]!.box.w;
  for (const [by, to] of [[40, 344], [-40, 264], [-900, 200]] as const) { const next = resize(root, BOX, leastFor, seam.split, seam.index, by); assert.equal(first(next), to); sound(next); }
  const far = resize(root, BOX, leastFor, seam.split, seam.index, 5000), chart = place(far, BOX, leastFor).stacks.find((s) => s.stack.panes[0]!.kind === 'GP')!.box.w;
  assert.equal(chart, 300);
  assert.equal(seam.box.w, GAP);
});

test('the keyboard finds the pane next door', () => {
  const placed = place(trade(), BOX, leastFor), at = (kind: string) => placed.stacks.find((s) => s.stack.panes.some((p) => p.kind === kind))!.stack.id;
  assert.equal(beside(placed, at('WL'), 'right'), at('GP'));
  assert.equal(beside(placed, at('GP'), 'down'), at('POS'));
  assert.equal(beside(placed, at('POS'), 'right'), at('Q'));
  assert.equal(beside(placed, at('WL'), 'left'), undefined);
});

test('a smaller screen gets the same panes with fewer beside each other', () => {
  const root = trade(), isMain = (p: PaneAt) => p.kind === 'GP', tablet = fit(root, 'tablet', isMain, kindIn(root, 'Q').id)!;
  assert.deepEqual([600, 599, 1099, 1100].map((w) => sizeOf(w)), ['tablet', 'phone', 'tablet', 'laptop']);
  assert.deepEqual([sizeOf(844, 390), sizeOf(1180, 480), sizeOf(820, 1180)], ['phone', 'laptop', 'tablet'], 'a phone on its side is still a phone');
  assert.deepEqual([stacksOf(tablet).length, stacksOf(tablet)[1]!.panes[stacksOf(tablet)[1]!.at]!.kind], [2, 'Q']);
  assert.deepEqual(ids(tablet).sort(), ids(root).sort());
  sound(tablet, { ...BOX, w: 700 });
  const wide = fit(root, 'tablet', isMain, undefined, (p) => p.kind === 'Q')!;
  assert.deepEqual(stacksOf(wide).slice(0, 2).map((s) => s.panes.map((p) => p.kind)), [['Q'], ['GP']], 'one that needs as much room stands above the chart');
  assert.deepEqual(ids(wide).sort(), ids(root).sort());
});

test('undo steps back and forward, and a drag is one step', () => {
  let h = fresh<number>();
  h = note(h, 1, 'moved a pane'); h = note(h, 2, 'dragged', true); h = note(h, 3, 'dragged', true);
  const a = back(h, 4)!, b = back(a.history, a.to)!, c = again(b.history, b.to)!;
  assert.deepEqual([a.to, a.what, b.to, back(b.history, b.to), c.to], [2, 'dragged', 1, undefined, 2]);
  assert.equal(again(note(b.history, 1, 'new'), 9), undefined, 'a new change ends what could be done again');
});

test('a layout survives the device and a link, and rubbish is left out', () => {
  const saved = asMade('RELIANCE'), space = spaceAsMade(4, 'pro');
  saved.arranged.spaces[4] = space.root; saved.arranged.mine.push({ name: 'Mine', space }); saved.content['w4-1'] = { name: 'ITC', interval: '5m', choice: '+My list', sort: '-change' }; saved.arranged.lists.push({ name: 'My list', ids: ['ITC', 'TCS'] });
  assert.deepEqual(read(JSON.stringify(saved), 'TCS'), saved);
  assert.deepEqual(fromLink(toLink(space)), space);
  for (const bad of ['', '{}', 'null', '[]', '{"v":1}', '{"v":1,"arranged":{"spaces":{"1":{"id":"a","panes":[{"id":"b","kind":"<img>","link":1}]}},"look":{"accent":"red"}},"groups":{"1":{"name":"<b>"}}}']) assert.deepEqual(read(bad, 'TCS'), asMade('TCS'));
  assert.equal(fromLink('!!'), undefined);
  assert.equal(fromLink(btoa('{"root":{"id":"a","way":"row","parts":[]}}')), undefined);
  const deep = (n: number): unknown => (n ? { id: `d${n}`, way: 'row', parts: [{ node: deep(n - 1), size: 1 }, { node: { id: `e${n}`, panes: [{ id: `f${n}`, kind: 'Q', link: 1 }], at: 9 }, size: 1 }] } : { id: 'z', panes: [], at: 0 });
  assert.ok(panesOf(fromLink(btoa(JSON.stringify({ root: deep(60) })))?.root).length < 12);
  const copy = renamed(space, 'k1');
  assert.deepEqual([panesOf(copy.root).length, panesOf(copy.root).some((p) => ids(space.root).includes(p.id))], [panesOf(space.root).length, false]);
});

test('studies, lenses and drawings survive the device, and a chart takes its studies along in a link', () => {
  const saved = asMade('RELIANCE'), at = { time: 1798103700, price: 136_520 };
  saved.content['w1-chart'] = { type: 'Heikin-Ashi', lens: 'मेरा', versus: ['TCS'], aids: ['magnet'], tools: false, signs: false };
  saved.arranged.studies['w1-chart/Trend'] = [{ of: 'VOL' }, { of: 'EMA', with: [34] }]; saved.arranged.lenses.push({ name: 'मेरा', studies: [{ of: 'RSI' }] });
  saved.arranged.drawings['ITC'] = [{ id: 'd1', of: 'trend', at: [at, { ...at, price: 136_000.5 }] }, { id: 'd2', of: 'note', at: [at], words: 'Look <b>here</b>', locked: true }, { id: 'd3', of: 'plan', at: planned(at, { ...at, price: 136_000 }) }];
  assert.deepEqual(read(JSON.stringify(saved), 'TCS'), saved);
  const space: Space = { root: spaceAsMade(1, 'pro').root, content: { 'w1-chart': { lens: 'मेरा', sets: { मेरा: [{ of: 'RSI', with: [9] }] } } } };
  assert.deepEqual(fromLink(toLink(space)), space);
  const [a, stop, target] = planned(at, { ...at, price: 136_000 });
  assert.deepEqual([a!.price - stop!.price, target!.price - a!.price], [520, 1040]);
  // What is not a study, a lens or a drawing is left out, one at a time.
  const bad = { v: 1, arranged: { studies: { 'w1-chart/Trend': [{ of: 'EVIL' }, { of: 'EMA', with: ['x'] }, { of: 'RSI', with: [1, 2, 3, 4, 5, 6] }], '../x': [{ of: 'RSI' }] }, lenses: [{ name: 'Trend', studies: [] }, { name: '<>' }, { name: ' My  lens ', studies: 7 }], drawings: { ITC: [{ id: 'x', of: 'trend', at: [at] }, { id: 'y', of: 'level', at: [{ time: null, price: 1 }] }, { id: '<i>', of: 'level', at: [at] }, { id: 'z', of: 'level', at: [at], words: 7, locked: 'yes' }], '<b>': [] } }, content: { a: { type: 'Pie', lens: 7, versus: 'TCS', aids: ['magnet', 'evil'], sets: { '<x>': [] } } } }, { arranged, content } = read(JSON.stringify(bad), 'TCS');
  assert.deepEqual([arranged.studies, arranged.lenses, arranged.drawings, content['a']], [{ 'w1-chart/Trend': [{ of: 'EMA' }, { of: 'RSI' }] }, [{ name: 'My lens', studies: [] }], { ITC: [{ id: 'z', of: 'level', at: [at] }] }, { aids: ['magnet'] }]);
  // Past the most that is kept, the oldest go.
  assert.deepEqual(read(JSON.stringify({ v: 1, arranged: { drawings: { ITC: Array.from({ length: 70 }, (_, i) => ({ id: `n${i}`, of: 'level', at: [at] })) } } }), 'TCS').arranged.drawings['ITC']!.map((d) => d.id).filter((_, i, all) => !i || i === all.length - 1), ['n10', 'n69']);
});

test('no two style sheets place the same class, because the later one would move the other’s things', () => {
  const look = resolve(import.meta.dirname, '../look'), placed = new Map<string, Set<string>>();
  for (const file of readdirSync(look).filter((f) => f.endsWith('.css'))) {
    const text = readFileSync(resolve(look, file), 'utf8').replaceAll(/\/\*[\s\S]*?\*\//g, '');
    for (const [, all, body] of text.matchAll(/([^{}]+)\{([^{}]*)\}/g)) if (/(^|;)\s*(display|position)\s*:(?!\s*none)/.test(body!)) for (const name of all!.split(',').map((s) => s.trim()).filter((s) => /^\.[a-z-]+$/.test(s))) placed.set(name, (placed.get(name) ?? new Set()).add(file));
  }
  assert.deepEqual([...placed].filter(([, files]) => files.size > 1).map(([name, files]) => `${name} in ${[...files].join(' and ')}`), []);
});
