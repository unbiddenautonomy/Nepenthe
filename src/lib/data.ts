import { loadAll } from './load.ts';
/** The checked project files, read once per build. */
export const data = loadAll();
