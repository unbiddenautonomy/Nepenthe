/** What the page calls things. */
import type { Lesson, Method } from '../core/spec.ts';
import type { Body } from '../core/world.ts';

export const NAMES: Record<Method, string> = { flow: 'Flow matching', diffusion: 'Diffusion', regression: 'Plain regression', planner: 'Planner' };
export const LESSON_NAMES: Record<Lesson, string> = { A: 'Thali', B: 'Thali and tumbler', C: 'Thali and spoon', D: 'Full tray' };
export const BODY_NAMES: Record<Body, string> = { thali: 'thali', spoon: 'spoon', tumbler: 'tumbler' };
