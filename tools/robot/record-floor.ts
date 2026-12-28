/**
 * Records the episodes that the room plays when its setting says `recorded`: the first two test layouts of every
 * lesson, for each method, as they came. Nothing is chosen.
 *
 *   npm run floor -w @nepenthe/robot-school
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { episodeOf, LOOKS, Run, type Actor, type Plan } from '../../packages/robot-school/core/episode.ts';
import { writeFloor } from '../../packages/robot-school/core/floor.ts';
import { writeLink } from '../../packages/robot-school/core/link.ts';
import { planner } from '../../packages/robot-school/core/planner.ts';
import { LESSONS, METHODS, SPEC } from '../../packages/robot-school/core/spec.ts';
import { shipped } from '../../packages/robot-school/scripts/golden.ts';
import { flag } from './pool.ts';

const EACH = 2, candidates = SPEC.policy.candidates;
const episodes = METHODS.flatMap((method) => { const actor: Actor = method === 'planner' ? planner : shipped(method); return LESSONS.flatMap((lesson) => Array.from({ length: EACH }, (_, i) => {
  const episode = episodeOf({ lesson, layout: SPEC.sets.test[0] + i, method }), run = new Run(episode, () => actor, candidates), plans: { move: number; plan: Plan; candidates: number }[] = [];
  while (!run.over) { run.candidates = run.move % LOOKS ? 1 : candidates; const plan = run.think(); if (plans.at(-1)?.plan !== plan) plans.push({ move: run.move, plan, candidates }); run.next(); }
  return { about: { link: writeLink(episode), fingerprint: run.outcome().fingerprint, steps: episode.steps }, plans };
})); });
const file = writeFloor(flag('date') ?? new Date().toISOString().slice(0, 10), episodes), out = fileURLToPath(new URL('../../packages/robot-school/public/recorded/', import.meta.url));
mkdirSync(out, { recursive: true }); writeFileSync(`${out}floor.bin`, file);
console.log(`${episodes.length} episodes, ${episodes.reduce((sum, e) => sum + e.plans.length, 0)} plans, ${(file.length / 1024).toFixed(0)} KB.`);
