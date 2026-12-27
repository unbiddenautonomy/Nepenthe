import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ScriptedGuide, guideWords } from '../src/lib/guide.ts';
import { loadAll } from '../src/lib/load.ts';

const talk = (env = {}) => {
  const d = loadAll(undefined, env);
  const guide = new ScriptedGuide(guideWords(d.words), d.projects.map((p) => ({ id: p.id, title: p.title, plain: p.plain!, section: p.sectionName, try: p.try, status: p.status })));
  return (q: string) => guide.answer(q, { page: '/' });
};

test('the scripted guide finds projects, answers from the words file and admits what it does not know', async () => {
  const ask = talk();
  assert.equal((await ask('open rangrez')).open, 'rangrez');
  assert.equal((await ask('miya biwi wallet')).open, undefined);
  assert.match((await ask('something for a restaurant')).text, /^Mausam/);
  assert.match((await ask('What does it cost?')).text, /asks for money/);
  assert.deepEqual(await ask('I want something like Mausam'), { text: 'Tell us what you would change in Mausam.', links: [{ label: 'Send a note', href: '/p/mausam' }] });
  assert.ok((await ask('show me games')).links!.length >= 2);
  assert.match((await ask('zebra')).text, /no written answer/);
  assert.match((await ask('  ')).text, /Type the name/);
});
test('the guide speaks with whichever words are on', async () => {
  const ask = talk({ WORDS: 'other', WORDS_DIR: 'tests/words' });
  assert.equal((await ask('What does it cost?')).text, 'It depends on the wood.');
  assert.deepEqual((await ask('who are you')).links, [{ label: 'Working with me', href: '/with-me' }]);
  assert.equal((await ask('')).text, 'Name a gadget.');
});
