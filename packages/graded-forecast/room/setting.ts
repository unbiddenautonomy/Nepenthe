/** One small file beside the page sets what the room does. It can be changed without a new build, and a missing or damaged one changes nothing. */
import type { Judge } from '../core/pack.ts';

export interface Setting {
  /** `recorded` runs on the copy in the site, says its date, and asks nothing of the site's server. */
  level: 'live' | 'recorded';
  /** Whether bets join the crowd. If not, they stay on the visitor's device. */
  crowd: boolean;
  /** Who judges when the league opens. */
  judge: Judge;
  /** Whether a city's forecast for tomorrow stays closed until the visitor has bet on it. */
  hide: boolean;
}
const USUAL: Setting = { level: 'live', crowd: true, judge: 'airport', hide: true };

export function readSetting(from: unknown): Setting {
  const { v, level, bets, open_on_truth: truth, hide_until_bet: hide } = (from ?? {}) as Record<string, unknown>;
  if (v !== 1) return USUAL;
  const recorded = level === 'recorded';
  return { level: recorded ? 'recorded' : 'live', crowd: !recorded && bets !== 'off', judge: truth === 'analysis' ? 'analysis' : 'airport', hide: hide !== false };
}
/** The room never waits long for it. */
export async function fetchSetting(): Promise<Setting> {
  try { return readSetting(await (await fetch(new URL('setting.json', document.baseURI), { signal: AbortSignal.timeout(2000) })).json()); } catch { return USUAL; }
}
