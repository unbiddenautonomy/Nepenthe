// Bodies as a visitor might draw them, not tuned in any way.
import { writeFileSync } from 'node:fs';
const { problemsWith } = await import(`${process.env.SS}/core/body.ts`);
const draw = (id, name, points, joins) => ({ v: 1, id, name, points, springs: joins.trim().split(/\s+/).map((j) => [...j.split('-').map(Number), 1]) });
const all = [
  draw('giraffe', 'Giraffe', [[1, 0], [4, 0], [7, 0], [10, 0], [2, 5], [8, 5], [3, 8], [8, 8], [11, 12], [13, 12]], '0-4 1-4 0-6 1-6 2-5 3-5 2-7 3-7 4-5 4-6 5-7 6-7 4-7 5-6 7-8 5-8 8-9 7-9'),
  draw('person', 'Stick person', [[2, 0], [6, 0], [3, 4], [5, 4], [3, 8], [5, 8], [1, 6], [7, 6], [4, 11]], '0-2 1-3 0-3 1-2 2-3 2-4 3-5 2-5 3-4 4-5 4-6 2-6 5-7 3-7 4-8 5-8'),
  draw('wheel', 'Wheel', [[3, 0], [7, 0], [10, 3], [10, 7], [7, 10], [3, 10], [0, 7], [0, 3], [5, 5]], '0-1 1-2 2-3 3-4 4-5 5-6 6-7 7-0 0-8 1-8 2-8 3-8 4-8 5-8 6-8 7-8'),
  draw('crab', 'Crab', [[0, 0], [4, 0], [9, 0], [13, 0], [1, 3], [5, 3], [8, 3], [12, 3], [6, 5]], '0-4 1-5 2-6 3-7 4-5 5-6 6-7 0-5 1-4 2-7 3-6 1-6 2-5 4-8 5-8 6-8 7-8'),
  draw('box', 'Box', [[0, 0], [8, 0], [0, 8], [8, 8]], '0-1 1-3 3-2 2-0 0-3 1-2'),
  draw('snail', 'Snail', [[0, 0], [4, 0], [8, 0], [12, 0], [2, 4], [6, 5], [4, 7], [12, 4]], '0-1 1-2 2-3 0-4 1-4 1-5 2-5 4-5 4-6 5-6 3-7 2-7'),
];
for (const b of all) { const p = problemsWith(b); if (p.length) throw new Error(`${b.id}: ${p}`); }
writeFileSync(new URL('visitors.json', import.meta.url), JSON.stringify(all, null, 0)); console.log(all.map((b) => `${b.id} ${b.points.length} ${b.springs.length}`).join(', '));
