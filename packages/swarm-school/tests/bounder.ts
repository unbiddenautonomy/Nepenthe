/** The first dog, which is muscle all through, and a brain that lets it bound in the room as built. */
import { unpackBrain } from '../core/brain.ts';
import { readLink } from '../core/link.ts';
import { dog } from '../zoo/dog.ts';
import stored from './fixtures/bounder.json' with { type: 'json' };

const read = readLink(stored.link);
if (!read.ok || !read.shared.brain) throw new Error('The stored dog cannot be read.');
export const champion = unpackBrain(read.shared.brain);
export { dog };
