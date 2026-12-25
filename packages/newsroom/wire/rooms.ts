/** The six rooms the sample lines and training headlines are written for. They go when the wire's lines are written for the fifty companies. */
export const TICKERS = [
  { id: 'CLUB', room: 'Club' },
  { id: 'REST', room: 'Restaurant' },
  { id: 'FLAT', room: 'The Flat' },
  { id: 'GRGE', room: 'Garage' },
  { id: 'PRLR', room: 'Parlour' },
  { id: 'DECK', room: 'Drone deck' },
] as const;
export type Ticker = (typeof TICKERS)[number]['id'];
