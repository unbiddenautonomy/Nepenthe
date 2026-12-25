import type { Paise } from '../contract/feed.ts';

const RUPEES = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' }), WHOLE = new Intl.NumberFormat('en-IN');
/** Money as India writes it: ₹1,00,000.00. */
export const rupees = (paise: Paise): string => RUPEES.format(paise / 100);
export const count = (n: number): string => WHOLE.format(n);
