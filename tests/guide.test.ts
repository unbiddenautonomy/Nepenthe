import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ScriptedGuide } from '../src/lib/guide.ts';
import { loadAll } from '../src/lib/load.ts';
const d = loadAll(undefined, {});
const guide = new ScriptedGuide(d.answers, d.projects.map((p) => ({ id: p.id, title: p.title, plain: p.plain!, section: p.sectionName, try: p.try, status: p.status })));
const ask = (q: string) => guide.answer(q, { page: '/' });

test('the scripted guide finds projects, answers from the list and admits what it does not know', async () => {
  assert.equal((await ask('open rangrez')).open, 'rangrez');
  assert.equal((await ask('miya biwi wallet')).open, undefined);
  assert.match((await ask('something for a restaurant')).text, /^Mausam/);
  assert.match((await ask('What does it cost?')).text, /no price list/);
  assert.equal((await ask('I want something like Mausam'))!.links![0]!.href, '/with-me?like=mausam#contact');
  assert.ok((await ask('show me games')).links!.length >= 2);
  assert.match((await ask('zebra')).text, /no written answer/);
  assert.match((await ask('  ')).text, /Type the name/);
});
test('every link in the written answers stays on the site', () => {
  for (const a of d.answers) for (const l of a.links ?? []) assert.match(l.href, /^\//);
});
