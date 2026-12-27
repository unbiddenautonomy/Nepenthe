/** One small file beside the page sets what the room runs. It can be changed without a new build, and a missing or damaged one changes nothing. */
export interface Setting {
  /** `recorded` switches the learner off for everybody, and the room plays its recorded lessons. */
  level: 'live' | 'recorded';
  /** `recorded` takes the Board's Run it here away. */
  runs: 'live' | 'recorded';
  /** The most creatures that a small screen and a large one are offered. */
  largest: { phone: number; laptop: number };
}
const USUAL: Setting = { level: 'live', runs: 'live', largest: { phone: 1024, laptop: 16384 } };

export function readSetting(from: unknown): Setting {
  const { v, level, board_runs: runs, largest_swarm: most } = (from ?? {}) as { v?: unknown; level?: unknown; board_runs?: unknown; largest_swarm?: { phone?: unknown; laptop?: unknown } };
  if (v !== 1) return USUAL;
  const size = (n: unknown, usual: number) => (typeof n === 'number' && n > 0 ? n : usual);
  return { level: level === 'recorded' ? 'recorded' : 'live', runs: level === 'recorded' || runs === 'recorded' ? 'recorded' : 'live', largest: { phone: size(most?.phone, USUAL.largest.phone), laptop: size(most?.laptop, USUAL.largest.laptop) } };
}
/** The room never waits long for it. */
export async function fetchSetting(): Promise<Setting> {
  try { return readSetting(await (await fetch(new URL('setting.json', document.baseURI), { signal: AbortSignal.timeout(2000) })).json()); } catch { return USUAL; }
}
