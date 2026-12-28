/** The recorded lessons, by the names that `lessonId` gives. Each is a file of its own, fetched when somebody opens it. */
import type { StoredLesson } from '../zoo/lesson.ts';

export const LESSONS: Readonly<Record<string, () => Promise<StoredLesson>>> = {
  stool: async () => (await import('../zoo/lessons/stool.json')).default as StoredLesson,
  tent: async () => (await import('../zoo/lessons/tent.json')).default as StoredLesson,
  worm: async () => (await import('../zoo/lessons/worm.json')).default as StoredLesson,
  hound_animal: async () => (await import('../zoo/lessons/hound_animal.json')).default as StoredLesson,
  dromedary_animal: async () => (await import('../zoo/lessons/dromedary_animal.json')).default as StoredLesson,
  kangaroo_animal: async () => (await import('../zoo/lessons/kangaroo_animal.json')).default as StoredLesson,
  stool_animal: async () => (await import('../zoo/lessons/stool_animal.json')).default as StoredLesson,
  tent_animal: async () => (await import('../zoo/lessons/tent_animal.json')).default as StoredLesson,
  worm_animal: async () => (await import('../zoo/lessons/worm_animal.json')).default as StoredLesson,
  hound_lame: async () => (await import('../zoo/lessons/hound_lame.json')).default as StoredLesson,
  hound_course: async () => (await import('../zoo/lessons/hound_course.json')).default as StoredLesson,
  hound_food: async () => (await import('../zoo/lessons/hound_food.json')).default as StoredLesson,
};
