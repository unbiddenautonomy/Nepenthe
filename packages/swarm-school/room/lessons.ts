/** The recorded lessons. Each is a file of its own, fetched when somebody opens it. */
import type { StoredLesson } from '../zoo/lesson.ts';

export const LESSONS: Readonly<Record<string, () => Promise<StoredLesson>>> = {
  dog: async () => (await import('../zoo/lessons/dog.json')).default,
  camel: async () => (await import('../zoo/lessons/camel.json')).default,
  hopper: async () => (await import('../zoo/lessons/hopper.json')).default,
  stool: async () => (await import('../zoo/lessons/stool.json')).default,
  tent: async () => (await import('../zoo/lessons/tent.json')).default,
  worm: async () => (await import('../zoo/lessons/worm.json')).default,
};
