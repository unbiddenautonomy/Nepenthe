import type { HeadlineKind, StorySource, Way } from '@nepenthe/market-core';
import type { Ticker } from './rooms.ts';

/** One line of the wire, with the label we give it. The market never reads the words. */
export interface Template { source: StorySource; kind: HeadlineKind; ticker: Ticker; way: Way | 0; text: string }

/**
 * Three voices. Notices is formal and always right. The House Wire is dry. Lift Talk is breathless, and has heard something.
 * These twenty are the samples to judge the voices by. The other 230 follow once they are settled.
 */
export const TEMPLATES: Template[] = [
  { source: 'notices', kind: 'report', ticker: 'CLUB', way: 1, text: 'The Club is granted a late licence until three.' },
  { source: 'notices', kind: 'report', ticker: 'GRGE', way: -1, text: 'The Garage is closed until further notice. A pillar has moved.' },
  { source: 'notices', kind: 'report', ticker: 'REST', way: 1, text: 'The Restaurant has passed its inspection. No remarks were made.' },
  { source: 'notices', kind: 'report', ticker: 'FLAT', way: -1, text: 'Residents of the Flat are advised that there is no hot water.' },
  { source: 'notices', kind: 'neutral', ticker: 'DECK', way: 0, text: 'The Drone deck will be swept on Thursday.' },

  { source: 'wire', kind: 'report', ticker: 'CLUB', way: 1, text: 'Club full past midnight for third night.' },
  { source: 'wire', kind: 'report', ticker: 'PRLR', way: 1, text: 'Parlour sells every seat for chess final. Both players surprised.' },
  { source: 'wire', kind: 'report', ticker: 'REST', way: -1, text: 'Restaurant runs out of plates. Diners offered bowls, then sympathy.' },
  { source: 'wire', kind: 'report', ticker: 'DECK', way: -1, text: 'Drone deck loses second drone this week. First one still missing.' },
  { source: 'wire', kind: 'development', ticker: 'CLUB', way: 1, text: 'Club queue now reaches the lift. Lift has declined to comment.' },
  { source: 'wire', kind: 'confirm', ticker: 'GRGE', way: 1, text: 'Garage lap record confirmed. Timing staff used two clocks.' },
  { source: 'wire', kind: 'deny', ticker: 'CLUB', way: 1, text: 'Club denies closing early. Also denies that the floor is sticky.' },
  { source: 'wire', kind: 'neutral', ticker: 'FLAT', way: 0, text: 'Flat repaints its door. It is the same colour.' },

  { source: 'talk', kind: 'report', ticker: 'GRGE', way: 1, text: 'Hearing the Garage lap record is about to go. Twice.' },
  { source: 'talk', kind: 'report', ticker: 'REST', way: 1, text: 'Someone who knows someone says the Restaurant is getting A STAR.' },
  { source: 'talk', kind: 'report', ticker: 'CLUB', way: -1, text: 'Club sound system is DEAD. Someone plugged in a kettle. Not a drill.' },
  { source: 'talk', kind: 'report', ticker: 'PRLR', way: -1, text: 'They are saying the Parlour lost the queen. The actual queen. From the set.' },
  { source: 'talk', kind: 'development', ticker: 'GRGE', way: 1, text: 'There is a CROWD at the Garage now. A crowd. With a flag.' },
  { source: 'talk', kind: 'confirm', ticker: 'REST', way: 1, text: 'TOLD YOU about the Restaurant. Told you. Look in the window.' },
  { source: 'talk', kind: 'deny', ticker: 'DECK', way: 1, text: 'OK so the Drone deck did NOT catch fire. It was toast. Sorry. Sorry.' },
];
