import assert from 'node:assert/strict';
import test from 'node:test';
import { History } from '../ask/history.ts';
import { apply, keep, learn, meaning, nameIn, readList, readTaught, stem, wordToTeach, type Taught } from '../ask/taught.ts';
import { trackOf } from '../core/track.ts';
import { asWritten, place, stands } from '../core/version.ts';
import { loadReader, requests } from '../scripts/ask.ts';
import { house } from '../styles/house.ts';

const reader = loadReader(new URL('../ask/model/band.bin', import.meta.url)), { tempo: own, flavour } = trackOf(3, house), home = { own, flavour }, plain = asWritten(3);
/** Thirty words that mean nothing to the band, each with its comparison. */
const WORDS = 'spicy/spicier zonky/zonkier floofy/floofier glimmery/glimmerier wobbly/wobblier tokyo jellyfish tuesday goblin velvety/velvetier moonjuice crispy/crispier zesty/zestier swampy/swampier grandma neon pillowy/pillowier robot marzipan frosty/frostier banger siesta turbo flamingo cosy/cosier drizzly/drizzlier plonky/plonkier haribo rooftop snarly/snarlier'.split(' ').map((w) => w.split('/') as [string, string?]);
const SAID: [(w: string, more?: string) => string, Taught['name'], boolean][] = [
  [(w) => `make it ${w}`, 'plain', false], [(w) => `a bit ${w}`, 'little', false], [(w) => `really ${w} please`, 'lots', false], [(w) => `can you make it more ${w}`, 'plain', false], [(w) => `something ${w}`, 'plain', false],
  [(w) => w, 'plain', false], [(w) => `${w} and no hats`, 'plain', false], [(w) => `not so ${w}`, 'plain', true], [(w) => `too ${w}`, 'plain', true], [(w, more) => (more ? `it should sound ${more}` : `it should sound like ${w}`), 'plain', false],
];
const taught = (name: string): Taught => ({ name, setting: false, to: { drums: 50, bright: 25 }, sounds: {}, hands: false, rolls: [] });

test('thirty taught words are found again in at least nine of ten rewordings, the right way round', () => {
  for (const [word, more] of WORDS) {
    const right = SAID.filter(([say, size, away]) => { const { found, answer } = readTaught(say(word, more), [taught(word)], reader); return found.length === 1 && found[0]!.size === size && found[0]!.away === away && answer.moves.map((m) => m.target).join() === (say(word, more).includes('hats') ? 'hats' : ''); });
    assert.ok(right.length >= 9, `${word}: ${SAID.filter((s) => !right.includes(s)).map(([say]) => say(word, more)).join('; ')}`);
  }
});
test('they stay out of requests that do not use them', () => {
  const all = [...requests('held-back'), ...requests('tuning')], words = WORDS.map(([w]) => taught(w)); let fired = 0, asked = 0;
  for (const { text } of all) { const said = (text.toLowerCase().match(/[a-z]+/g) ?? []).map(stem), own = words.filter((w) => !said.includes(stem(w.name))); asked++; if (readTaught(text, own, { read: () => ({ moves: [], guesses: [], outside: false, scene: false, seen: [] }) } as never).found.length) fired++; }
  assert.ok(fired / asked < 0.02, `${fired} of ${asked}`);
});
test('a word is what was done by hand, and it works from wherever the faders are', () => {
  const to = place({ ...plain, lineup: { sounds: { chords: 'reeds' }, hands: false, rolls: { bass: 1 } } }, { drums: 60, hats: 0 }, own), word = learn('spicy', plain, to, home), from = place(plain, { drums: -40, hats: 90 }, own), then = apply({ taught: word, size: 'plain', away: false }, from, home);
  assert.equal(stands(then, 'drums', own), 20); assert.equal(stands(then, 'hats', own), 0, 'what was turned off is turned off'); assert.equal(then.lineup.sounds.chords, 'reeds'); assert.equal(then.lineup.rolls.bass, 1);
  assert.equal(stands(apply({ taught: word, size: 'little', away: false }, plain, home), 'drums', own), 30); assert.equal(stands(apply({ taught: word, size: 'plain', away: true }, plain, home), 'drums', own), -60);
  assert.equal(meaning(taught('spicy'), home), 'brighter, busier drums');
});
test('a setting puts everything in its place, on any track', () => {
  const set = keep('sunday', place({ ...plain, lineup: { sounds: { bass: 'rolling' }, hands: true, rolls: { tune: 3 } } }, { mood: 50, tempo: 104, kick: 40 }, own), home), other = trackOf(99, house), there = { own: other.tempo, flavour: other.flavour }, then = apply({ taught: set, size: 'plain', away: false }, place(asWritten(99), { bright: -80 }, there.own), there);
  assert.deepEqual([stands(then, 'mood', there.own), stands(then, 'tempo', there.own), stands(then, 'kick', there.own), stands(then, 'bright', there.own), then.lineup.hands], [50, 104, 40, 0, true]);
});
test('the word to teach is the one the request hangs on', () => {
  for (const [text, word] of [['make it spicy', 'spicy'], ['give it some zing please', 'zing'], ['I want it to sound like a friday night', 'friday night'], ['more oomph!', 'oomph'], ['a bit less wobbly', 'wobbly'], ['more', 'more']] as const) assert.equal(wordToTeach(text), word);
  for (const [text, name] of [['call this sunday', 'sunday'], ['Save this as "late shift"', 'late shift'], ['remember this', null], ['keep it simple', null], ['keep it going that way', null], ['remember this as home', 'home'], ['call my mum', null], ['keep the chords', null]] as const) assert.equal(nameIn(text), name);
});
test('a list that was kept reads back, and a broken one does no harm', () => {
  const list = [taught('spicy'), keep('sunday', place(plain, { tempo: 100 }, own), home)];
  assert.deepEqual(readList(JSON.stringify(list)), list);
  for (const bad of [null, '', '{', '5', '[null,{}]', '[{"name":3}]']) assert.deepEqual(readList(bad), []);
  const [odd] = readList('[{"name":"x","to":{"bright":9999,"nope":3,"space":20},"sounds":{"bass":"trumpet"},"rolls":["bass","me"]}]'); assert.deepEqual(odd, { name: 'x', setting: false, to: { space: 20 }, sounds: {}, hands: false, rolls: ['bass'] });
  assert.ok(new History(plain, '', () => home));
});
