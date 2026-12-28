import assert from 'node:assert/strict';
import { test } from 'node:test';
import { RAIN, TEMPERATURE, type League } from '../core/pack.ts';
import { crowdSays } from '../room/crowd.ts';

const none = { n: 0, days: 0, average: null, gaps: null };
const league = (crowd?: League['crowd']): League => ({ temperature: { live: { airport: { forecasters: TEMPERATURE } } }, rain: { live: { forecasters: RAIN } }, ...(crowd ? { crowd } : {}) }) as unknown as League;

test('the crowd is set beside the others on its own days only', () => {
  for (const early of [league(), league({ bets: 3, temperature: none, rain: none })]) assert.match(crowdSays(early, 'temperature'), /at least five for a day\. That has not happened yet\.$/);
  const both = league({ bets: 900, temperature: { n: 1204, days: 80, average: [...TEMPERATURE.map((name) => ({ physics: 1.7, ai: 1.5, team: 1.2 } as Partial<Record<typeof name, number>>)[name] ?? 3), 1.9], gaps: null }, rain: { n: 1, days: 1, average: [0.4, 0.3, 0.25, 0.24, 0.2, 0.19, 0.18, 0.15], gaps: null } });
  assert.match(crowdSays(both, 'temperature'), /The 1,204 times that happened, it missed by 1\.90°, our best model by 1\.20°, ECMWF’s AI model by 1\.50° and its physics model by 1\.70°\.$/);
  assert.match(crowdSays(both, 'rain'), /The one time that happened, it missed by 0\.150, our trees by 0\.180 and ECMWF’s 50 runs by 0\.200\.$/);
});
