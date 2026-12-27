/** Lets scene-test.ts open a scene in a thread of its own and drive it tick by tick. It draws nothing. */
import { openSimulated } from '../src/open.ts';

Object.assign(globalThis, { openSimulated });
