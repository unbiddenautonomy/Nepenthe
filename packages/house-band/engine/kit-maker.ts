/** A helper off the page's own thread. It works out the drum hits before the first tap, so that the tap is answered at once. */
import { makeKit } from '../synth/drums.ts';
import type { KitMade, KitWanted } from './messages.ts';

const post = self as unknown as { postMessage(message: KitMade, move: Transferable[]): void; onmessage: ((e: MessageEvent<KitWanted>) => void) | null };
post.onmessage = ({ data: { rate } }) => {
  const kit = makeKit(rate);
  post.postMessage({ rate, kit }, Object.values(kit).flatMap((hits) => hits.flatMap((h) => [h.left.buffer, h.right.buffer] as Transferable[])));
};
