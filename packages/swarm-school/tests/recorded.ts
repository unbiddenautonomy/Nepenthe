/**
 * The runs behind the Board, the wall and the bars take some 70 hours of computing, so they are recorded once the world
 * is settled. Until then `public/setting.json` keeps all of them out of the room, and there is nothing here to compare
 * them with. Switching them on without new runs fails these tests, because every record names the world it was made in.
 */
import { readFileSync } from 'node:fs';
import { readSetting } from '../room/setting.ts';

const { records } = readSetting(JSON.parse(readFileSync(new URL('../public/setting.json', import.meta.url), 'utf8')));
export const recorded = { skip: records ? false : 'the room shows no records until they are made again' };
