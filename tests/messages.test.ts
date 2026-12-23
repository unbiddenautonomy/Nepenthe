import assert from 'node:assert/strict';
import { test } from 'node:test';
import { connect, readFromProject, readToProject } from '../src/lib/messages.ts';

test('known messages are read and unknown ones are ignored', () => {
  assert.deepEqual(readFromProject({ v: 1, type: 'ready', id: 'a' }, 'a'), { v: 1, type: 'ready', id: 'a' });
  assert.ok(readFromProject({ v: 1, type: 'score', id: 'a', value: 3 }, 'a'));
  assert.ok(readFromProject({ v: 1, type: 'signal', id: 'a', name: 'lap' }, 'a', ['lap']));
  for (const bad of [null, 'ready', { v: 2, type: 'ready', id: 'a' }, { v: 1, type: 'ready', id: 'b' }, { v: 1, type: 'signal', id: 'a', name: 'other' }, { v: 1, type: 'score', id: 'a', value: 'NaN' }, { v: 1, type: 'x', id: 'a' }])
    assert.equal(readFromProject(bad, 'a', ['lap']), null);
  assert.ok(readToProject({ v: 1, type: 'pause' }));
  assert.equal(readToProject({ v: 1, type: 'hello', theme: 'blue' }), null);
});
test('only the right frame on the right origin is heard, and undeclared controls are dropped', () => {
  const host = new EventTarget();
  const sent: unknown[] = [];
  const frame = { postMessage: (m: unknown, o: string) => sent.push([m, o]) } as unknown as Window;
  const heard: string[] = [];
  const line = connect({ frame, origin: 'https://a.example', id: 'a', controls: ['fader'], onMessage: (m) => heard.push(m.type), host: host as Window });
  const post = (origin: string, source: unknown) => host.dispatchEvent(Object.assign(new Event('message'), { origin, source, data: { v: 1, type: 'ready', id: 'a' } }));
  post('https://evil.example', frame);
  post('https://a.example', {});
  assert.deepEqual(heard, []);
  post('https://a.example', frame);
  assert.deepEqual(heard, ['ready']);
  assert.equal(line.send({ v: 1, type: 'control', name: 'other' }), false);
  assert.equal(line.send({ v: 1, type: 'control', name: 'fader', value: 1 }), true);
  assert.deepEqual(sent, [[{ v: 1, type: 'control', name: 'fader', value: 1 }, 'https://a.example']]);
  line.close();
  post('https://a.example', frame);
  assert.equal(heard.length, 1);
});
