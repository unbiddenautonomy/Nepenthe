/** Things to ask for, chosen for the track that is playing, and one change the band would make itself. */
import { give, roll, SOUND_NAMES, soundOf, type Home } from '../ask/change.ts';
import type { Track } from '../core/track.ts';
import { place, stands, type Control, type Version } from '../core/version.ts';

/** Three requests that do something on this track as it stands. */
export function examples(v: Version, home: Home): string[] {
  const at = (c: Control) => stands(v, c, home.own), sound = (p: 'bass' | 'chords' | 'tune') => soundOf(v, home, p);
  const ask: [boolean, string][] = [
    [sound('chords') !== 'reeds', 'chords like an organ'], [sound('tune') !== 'plucked string', 'a plucked tune'], [sound('chords') !== 'electric piano', 'piano chords'],
    [at('bright') > -50, 'a rainy night'], [at('mood') < 50, 'a sunny morning'],
    [!home.flavour.hands && !v.lineup.hands, 'add congas and slow it down a bit'], [home.flavour.hands && at('hands') > 0, 'no hand drums, more bass'], [at('pump') < 50, 'more pump, and another bassline'], [at('bassBusy') > -50, 'a simpler bass, and much darker'],
  ];
  // One about an instrument, one about a mood and one about the players, and another track starts elsewhere in each.
  return [ask.slice(0, 3), ask.slice(3, 5), ask.slice(5)].map((some) => { const can = some.filter(([does]) => does); return can[v.number % can.length]![1]; });
}

interface Idea { fits: boolean; to: () => Version; say: string }
/** One change, and the reason for it in this track. `nth` is how many have been asked for. */
export function surprise(v: Version, track: Track, home: Home, nth: number): { to: Version; say: string } {
  const at = (c: Control) => stands(v, c, home.own), set = (to: Partial<Record<Control, number>>) => () => place(v, to, home.own), { flavour } = home, minor = track.key.mode === 'minor';
  const bass = soundOf(v, home, 'bass'), chords = soundOf(v, home, 'chords'), tune = soundOf(v, home, 'tune'), name = (s: string) => SOUND_NAMES[s as 'round'].toLowerCase();
  const ideas: Idea[] = [
    { fits: chords !== 'reeds' && minor, to: () => give(v, home, 'chords', 'reeds'), say: `This track is in a minor key, and a reed organ leans into that more than the ${name(chords)} did.` },
    { fits: bass !== 'rolling' && at('tempo') >= 122, to: () => give(v, home, 'bass', 'rolling'), say: `At ${at('tempo')} beats a minute there is room for a bass that fills the gaps between the kicks.` },
    { fits: !flavour.hands && !v.lineup.hands, to: () => ({ ...v, lineup: { ...v.lineup, hands: true } }), say: 'This track was written without hand drums. They play between the beats, around the kick.' },
    { fits: tune !== 'plucked string' && chords === 'wide saws', to: () => give(v, home, 'tune', 'plucked string'), say: 'The chords are long and wide, so a short plucked tune is easier to hear on top of them.' },
    { fits: at('pump') < 40 && flavour.duck.depth < 10, to: set({ pump: 60 }), say: 'The band dips only a little under each kick on this track. Now it dips far enough to hear.' },
    { fits: at('bassBusy') > -40 && bass === 'rolling', to: set({ bassBusy: -60 }), say: 'The bass fills the space between the kicks. With fewer notes, the kick comes forward.' },
    { fits: !v.lineup.rolls.tune, to: () => roll(v, ['tune']), say: 'Another tune over the same four chords. It is the part people remember, so it changes the track most.' },
    { fits: at('space') < 50 && at('tempo') < 122, to: set({ space: 60 }), say: `At ${at('tempo')} beats a minute this is on the slow side for house, so the echoes have time to be heard.` },
    { fits: at('mood') < 50 && minor, to: set({ mood: 60 }), say: 'Each minor chord has a major neighbour that shares most of its notes, so the track can turn warmer without a new tune.' },
    { fits: true, to: () => roll(v, ['bass', 'chords']), say: 'The bass and the chords have new rhythms, and everything else stays as it was.' },
  ];
  const can = ideas.filter((i) => i.fits), { to, say } = can[(v.number + nth) % can.length]!;
  return { to: to(), say };
}
