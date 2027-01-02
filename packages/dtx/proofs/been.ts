import type { Page } from 'playwright-core';
import { SEEN } from '../src/desk/first.ts';

/** Makes the visitor one who has been here before, so that neither the card at the door nor a hint stands in the way of what a test is about. `more` is what else the desk kept from then. */
export const beenHere = (page: Page, more: object = {}): Promise<unknown> => page.addInitScript((saved) => { try { if (!localStorage.getItem('dtx')) localStorage.setItem('dtx', saved); } catch { /* A page with nowhere to keep things. */ } }, JSON.stringify({ v: 1, seen: SEEN, ...more }));
