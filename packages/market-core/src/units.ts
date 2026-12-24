/** 100 ms of market time. */
export type Tick = number;
/** Whole cents. */
export type Cents = number;
/** Whole paise, a hundred to the rupee. */
export type Paise = number;
/** 1 buys, -1 sells. */
export type Way = 1 | -1;

export const TICKS_PER_SECOND = 10;
export const DAY_TICKS: Tick = 3600;
export const OPEN_PRICE: Cents = 10000;

/** Shares in the building's own rooms. Volatility is a multiple of the average ticker's, and the six average 1. */
export const TICKERS = [
  { id: 'CLUB', room: 'Club', volatility: 1.2 },
  { id: 'REST', room: 'Restaurant', volatility: 0.9 },
  { id: 'FLAT', room: 'The Flat', volatility: 0.7 },
  { id: 'GRGE', room: 'Garage', volatility: 1.3 },
  { id: 'PRLR', room: 'Parlour', volatility: 0.8 },
  { id: 'DECK', room: 'Drone deck', volatility: 1.1 },
] as const;
export type Ticker = (typeof TICKERS)[number]['id'];
