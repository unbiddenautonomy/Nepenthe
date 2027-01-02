import type { Desk } from '../contract/connect.ts';
import type { Account, Passbook } from '../contract/broker.ts';
import type { Shelf } from './scene-desk.ts';

/** What of an account a passbook would say differently. Prices move all the time, and are not among it. */
const signOf = ({ fills, positions }: Account): string => `${fills.length} ${positions.map((p) => `${p.instrument} ${p.product} ${p.qty} ${JSON.stringify(p.exits ?? {})}`).join()}`;

/** Keeps the visitor's account on their device while they trade, and once more when the session is over. Gives a way to stop. */
export function keeping({ broker, play }: Desk, shelf: Shelf): () => void {
  let sign = signOf(broker.account()), on = true;
  const keep = () => { void broker.passbook?.().then((p) => { if (on) shelf.write(JSON.stringify(p)); }); };
  const stops = [broker.onAccount((a) => { const now = signOf(a); if (now !== sign) { sign = now; keep(); } }), play?.onStanding((now) => { if (now.state === 'over') keep(); })];
  return () => { on = false; for (const stop of stops) stop?.(); };
}
/** What was kept, as it was written. The market reads it through before it trusts a word of it. */
export function keptBy(shelf: Shelf): Passbook | undefined { try { return (JSON.parse(shelf.read() ?? 'null') ?? undefined) as Passbook | undefined; } catch { return undefined; } }
