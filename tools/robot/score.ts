/**
 * Plays layouts with a weights file, or the planner, through the room's own code, and says how it went.
 *
 *   npm run score -w @nepenthe/robot-school -- --weights weights/flow.rsw --steps 4            # the checking layouts
 *   npm run score -w @nepenthe/robot-school -- --weights weights/flow.rsw --lessons D --carries 4
 *
 * Choosing anything by what this prints is tuning, so it takes the checking layouts alone. The Board's recorder scores
 * the test.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { episodeOf, OPENING, play, type Actor, type Outcome } from '../../packages/robot-school/core/episode.ts';
import { planner } from '../../packages/robot-school/core/planner.ts';
import { Policy, readWeights } from '../../packages/robot-school/core/policy.ts';
import { checkingLayouts, LESSONS, mayTune, STEPS, type Lesson } from '../../packages/robot-school/core/spec.ts';
import { flag, shared } from './pool.ts';

const files = (flag('weights') ?? 'planner').split(','), steps = (flag('steps') ?? '4').split(',').map(Number), carries = (flag('carries') ?? `${OPENING.carries}`).split(',').map(Number), lessons = (flag('lessons') ?? LESSONS.join('')).split('') as Lesson[], many = Number(flag('many') ?? 100);
const actors = new Map<string, Actor>();
const actorOf = (file: string): Actor => { let a = actors.get(file); if (!a) actors.set(file, a = file === 'planner' ? planner : new Policy(readWeights(readFileSync(file)), 1)); return a; };

interface Job { file: string; steps: number; carries: number; lesson: Lesson; layouts: number[] }
const jobs: Job[] = files.flatMap((file) => steps.flatMap((k) => carries.flatMap((c) => lessons.flatMap((lesson) => {
  const all = checkingLayouts(lesson, many).map(mayTune);
  return [0, 1, 2, 3].map((part): Job => ({ file, steps: k, carries: c, lesson, layouts: all.filter((_, i) => i % 4 === part) }));
}))));
const answers = await shared(fileURLToPath(import.meta.url), jobs, (job): Outcome[] => { const actor = actorOf(job.file); if (!(STEPS[actor.method] as readonly number[]).includes(job.steps)) throw new Error(`${job.file} cannot be asked for ${job.steps} steps.`); return job.layouts.map((layout) => play(episodeOf({ lesson: job.lesson, layout, method: actor.method, steps: job.steps, carries: job.carries }), actor)); });

const share = (list: Outcome[], is: (o: Outcome) => boolean) => `${((100 * list.filter(is).length) / list.length).toFixed(0)}%`.padStart(4);
for (const file of files) for (const k of steps) for (const c of carries) {
  const of = (lesson: Lesson) => answers.filter((_, i) => { const j = jobs[i]!; return j.file === file && j.steps === k && j.carries === c && j.lesson === lesson; }).flat();
  console.log(`${file.split('/').at(-1)!.padEnd(22)} steps ${k} carries ${c}  ${lessons.map((l) => { const o = of(l); return `${l} ${share(o, (x) => x.success)} (tipped ${share(o, (x) => x.tipped)}, placed ${(o.reduce((s, x) => s + x.placement, 0) / o.length).toFixed(2)})`; }).join('  ')}`);
}
