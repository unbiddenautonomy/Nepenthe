import type { Page } from 'playwright-core';
import { SEEN } from '../src/desk/first.ts';

/** The day that the tests are played on, which is a Sunday, so the desk opens the Thursday before it, the last day of trading. A market of another day has its news and its quiet hours elsewhere. */
const DAY = Date.UTC(2026, 11, 27, 8);

/** Opens the page on the tests' own day. Its clock runs on from there. */
export const onTheDay = (page: Page): Promise<unknown> => page.addInitScript((day) => {
  const Real = Date, now = () => day + Math.round(performance.now());
  globalThis.Date = new Proxy(Real, { construct: (_, args) => Reflect.construct(Real, args.length ? args : [now()]) as Date, get: (_, key) => (key === 'now' ? now : Reflect.get(Real, key) as unknown) });
}, DAY);

/** Makes the visitor one who has been here before, so that neither the card at the door nor a hint stands in the way of what a test is about. `more` is what else the desk kept from then. */
export async function beenHere(page: Page, more: object = {}): Promise<void> {
  await onTheDay(page);
  await page.addInitScript((saved) => { try { if (!localStorage.getItem('dtx')) localStorage.setItem('dtx', saved); } catch { /* A page with nowhere to keep things. */ } }, JSON.stringify({ v: 1, seen: SEEN, ...more }));
}
