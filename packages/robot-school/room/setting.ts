/** One small file beside the page sets what the room runs. It can be changed without a new build, and a missing or damaged one changes nothing. */
import { SPEC } from '../core/spec.ts';
import { PACES, type Pace } from './player.ts';

export interface Setting {
  /** `recorded` plays recorded episodes for everybody, and no network is ever fetched. */
  level: 'live' | 'recorded';
  /** How many plans are weighed on a small screen and on a large one. */
  candidates: { phone: number; laptop: number };
  /** The pace that the page opens with. */
  thinking: Pace;
  /** `recorded` takes the Board's Run it here away. */
  runs: 'live' | 'recorded';
}
export const USUAL: Setting = { level: 'live', candidates: { phone: SPEC.policy.candidates, laptop: SPEC.policy.candidates }, thinking: 'slow', runs: 'live' };

export function readSetting(from: unknown): Setting {
  const { v, level, candidates, thinking, board_runs: runs } = (from ?? {}) as { v?: unknown; level?: unknown; candidates?: { phone?: unknown; laptop?: unknown }; thinking?: unknown; board_runs?: unknown };
  if (v !== 1) return USUAL;
  const many = (n: unknown) => (typeof n === 'number' && Number.isInteger(n) && n >= 1 && n <= SPEC.policy.candidates ? n : SPEC.policy.candidates);
  return { level: level === 'recorded' ? 'recorded' : 'live', candidates: { phone: many(candidates?.phone), laptop: many(candidates?.laptop) }, thinking: PACES.find((p) => p === thinking) ?? USUAL.thinking, runs: level === 'recorded' || runs === 'recorded' ? 'recorded' : 'live' };
}
/** The room never waits long for it. */
export async function fetchSetting(): Promise<Setting> {
  // A page saved as one file has nothing beside it.
  if (document.documentElement.dataset['mode']) return USUAL;
  try { return readSetting(await (await fetch(`${import.meta.env.BASE_URL}setting.json`, { signal: AbortSignal.timeout(2000) })).json()); } catch { return USUAL; }
}
