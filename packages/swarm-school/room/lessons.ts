/** The recorded lessons, by the names that `lessonId` gives. Each is a file of its own, fetched when somebody opens it. */
import type { StoredLesson } from '../zoo/lesson.ts';

export const LESSONS: Readonly<Record<string, () => Promise<StoredLesson>>> = {
  dog: async () => (await import('../zoo/lessons/dog.json')).default,
  camel: async () => (await import('../zoo/lessons/camel.json')).default,
  hopper: async () => (await import('../zoo/lessons/hopper.json')).default,
  stool: async () => (await import('../zoo/lessons/stool.json')).default,
  tent: async () => (await import('../zoo/lessons/tent.json')).default,
  worm: async () => (await import('../zoo/lessons/worm.json')).default,
  dog_animal: async () => (await import('../zoo/lessons/dog_animal.json')).default as StoredLesson,
  camel_animal: async () => (await import('../zoo/lessons/camel_animal.json')).default as StoredLesson,
  hopper_animal: async () => (await import('../zoo/lessons/hopper_animal.json')).default as StoredLesson,
  stool_animal: async () => (await import('../zoo/lessons/stool_animal.json')).default as StoredLesson,
  tent_animal: async () => (await import('../zoo/lessons/tent_animal.json')).default as StoredLesson,
  worm_animal: async () => (await import('../zoo/lessons/worm_animal.json')).default as StoredLesson,
  dog_lame: async () => (await import('../zoo/lessons/dog_lame.json')).default as StoredLesson,
};
