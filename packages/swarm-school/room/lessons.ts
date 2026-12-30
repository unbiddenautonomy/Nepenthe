/** The recorded lessons, by the names that `lessonId` gives. Each is a file of its own, fetched when somebody opens it. */
import type { StoredLesson } from '../zoo/lesson.ts';

export const LESSONS: Readonly<Record<string, () => Promise<StoredLesson>>> = {
  hound: async () => (await import('../zoo/lessons/hound.json')).default as StoredLesson,
  dromedary: async () => (await import('../zoo/lessons/dromedary.json')).default as StoredLesson,
  kangaroo: async () => (await import('../zoo/lessons/kangaroo.json')).default as StoredLesson,
  elephant: async () => (await import('../zoo/lessons/elephant.json')).default as StoredLesson,
  giraffe: async () => (await import('../zoo/lessons/giraffe.json')).default as StoredLesson,
  ostrich: async () => (await import('../zoo/lessons/ostrich.json')).default as StoredLesson,
  beetle: async () => (await import('../zoo/lessons/beetle.json')).default as StoredLesson,
  person: async () => (await import('../zoo/lessons/person.json')).default as StoredLesson,
  stool: async () => (await import('../zoo/lessons/stool.json')).default as StoredLesson,
  tent: async () => (await import('../zoo/lessons/tent.json')).default as StoredLesson,
  worm: async () => (await import('../zoo/lessons/worm.json')).default as StoredLesson,
  hound_lame: async () => (await import('../zoo/lessons/hound_lame.json')).default as StoredLesson,
};
