/** Everything the command line can open. A function that is not built yet says which part of the desk it comes with. */
export const GROUPS = ['Market', 'Charts', 'Trading', 'Order flow', 'Options and futures', 'News', 'Assistants', 'Desk and study', 'Research', 'Play'] as const;
export type FunctionGroup = (typeof GROUPS)[number];
const LATER = {
  next: 'Comes next', market: 'Comes with the living market', play: 'Comes with the ways to play', options: 'Comes with the options desk', assistant: 'Comes with the assistant', deep: 'Comes with the deep tools',
} as const;
export interface DeskFunction {
  code: string; name: string; group: FunctionGroup;
  /** Other words people use for it. */
  words: string;
  /** Why it cannot be opened yet. */
  later?: string;
  /** What may be typed beside it. Anything that calls a function, a person or later the assistant, gives it these and nothing else. */
  takes?: readonly Input[];
}
export type Input = 'name' | 'interval' | 'study' | 'lens' | 'order' | 'scan' | 'price';
const TAKES: Record<string, readonly Input[]> = { WL: [], Q: ['name'], GP: ['name', 'interval'], IND: ['name', 'study'], DRAW: ['name'], CMP: ['name'], LENS: ['name', 'lens'], VITAL: ['name'], TICKET: ['name'], B: ['order'], LAD: ['name'], CHG: [], SIZE: ['name'], ORD: [], POS: [], TRD: [], FUNDS: [], TAPE: ['name'], LAY: [], KEYS: [], HELP: [], TOUR: [], FEED: [], DATA: [], SCENE: [], XRAY: ['name'], SCORE: [], GLOB: [], BRD: ['name'], IDX: [], DES: ['name'], HEAT: [], SECT: [], SCAN: ['scan'], ALERT: ['name', 'price'], MOV: [], FLOW: [] };

const lines: Record<FunctionGroup, string> = {
  'Market': `WL|Watchlist|names list
Q|Quote and depth|book bids asks order five levels
DES|Company page|about profile description results peers year range
HEAT|Heat map|map heatmap treemap all companies
SECT|Sector board|industries rotation leading lagging
MOV|Movers|gainers losers active busy breakouts volume shocks
BRD|Breadth|advances declines market signs pull contribution points
SCAN|Screener|scan scans filter find conditions
IDX|Indices|nifty index sectors vix
GLOB|Global cues|crude oil dollar rupee rates results outside causes
VITAL|Vital signs|normal day activity cost state move range`,
  'Charts': `GP|Chart|graph candles price
MGP|Chart grid|deep|several multi
IND|Indicators|studies rsi vwap
DRAW|Drawing tools|trend line fibonacci
FX|Formula editor|deep|custom
TPL|Chart templates|deep|saved studies
CMP|Compare|overlay relative
LENS|Lenses|studies question
EVID|Evidence board|deep|eight questions`,
  'Trading': `TICKET|Order ticket|buy sell trade
B|Quick order|buy sell
LAD|Ladder|dom price book
ORD|Orders|working open
POS|Positions|holdings profit
TRD|Trades|fills executed
FUNDS|Funds and margin|money cash limits charges
BSKT|Basket|deep|several orders
ALGO|Execution algos|deep|twap vwap iceberg
GTT|Triggers|deep|good till conditional
KILL|Kill switch|options|flatten everything
MARG|Margin calculator|options|span
CHG|Contract note|charges tax brokerage
SIZE|Position sizer|risk how many shares
PAIR|Pairs ticket|options|spread
HEDGE|Delta hedge|options|gamma
SCALE|Scale-in order|deep|ladder in`,
  'Order flow': `TAPE|Tape|time and sales prints trades
FOOT|Footprint|deep|cluster
LIQ|Liquidity map|deep|heat book
PROF|Volume profile|deep|value area
OBI|Pressure|deep|imbalance bid ask
PBOARD|Pressure board|deep|imbalance all
MICRO|Microstructure sheet|deep|spread refill`,
  'Options and futures': `CHAIN|Option chain|options|calls puts strikes
BUILD|Strategy builder|options|spread straddle
PAYOFF|Payoff|options|what if
GREEKS|Greeks|options|delta gamma theta vega
VOL|Volatility|options|smile skew vix
OI|Open interest|options|max pain
FUT|Futures board|options|basis carry
EXP|Expiry dashboard|options|pin
OFLOW|Option flow|options|build-up unusual
PIN|Pin forecast|options|expiry close`,
  'News': `WIRE|Wire|market|news headlines
STORY|Story|market|headline
IMPACT|Impact|market|event effect
PRESS|Write a headline|market|rumour post
READ|How it was read|market|sentiment
SRC|Sources|market|credibility
CAL|Calendar|market|events results dates`,
  'Assistants': `SIG|Signals|assistant|entries
ML|Models|assistant|forecast machine learning
RADAR|Radar|assistant|attention
ANALOG|Analogs|assistant|similar days
LEVELS|Levels|assistant|support resistance
REGIME|Regime|assistant|weather
COACH|Trade review|assistant|debrief
ALERT|Alerts|notify tell bell ring sound
ASK|Ask the assistant|assistant|help question
WHY|Explain a move|assistant|reason cause
SQUAWK|Squawk|assistant|voice
BRIEF|Morning note|market|open
WRAP|Market wrap|market|close
AI|The assistants, on or off|assistant|switch models`,
  'Desk and study': `GHOST|The day without you|market|impact
PLAY|Playbooks|play|strategies house
LAB|Strategy lab|deep|backtest
REPLAY|Replay|deep|past
BENCH|Model scores|assistant|grades
JRNL|Journal|deep|diary notes
LINK|Share this day|play|copy
WALL|The desk’s own numbers|market|realism speed
LAY|Layouts|save workspace arrange
KEYS|Keys|hotkeys shortcuts keyboard
HELP|Help|functions all commands
FEED|Feed status|connection data
BOT|Bots|deep|automatic
ARENA|Arena|deep|competition
TOUR|Tour|learn start begin how
DATA|Any pane as a table|flip numbers copy csv
WIN|Windows|deep|second screen monitor
SCORE|Scorecard|results kpi win rate
LUCK|Skill and luck|play|chance`,
  'Research': `EVT|Event study|deep|average path
CORR|Correlations|deep|matrix
SEAS|Time-of-day patterns|deep|seasonality
FACT|Factor exposure|deep|beta
FLOW|Flows board|fii dii foreign domestic institutions block deals delivery
GRADE|Indicator grades|deep|score
ATTR|Attribution|options|where profit came from`,
  'Play': `SCENE|Scenes|mission level goal medal
ROLE|Roles|play|market maker
ARC|Arcade|play|drills
TODAY|Today’s market|play|daily
CAREER|Career|play|stages
WORLD|Experiments and the world builder|play|settings
FORK|Fork the day|play|rewind branch
XRAY|X-ray|truth hidden worth
GUIDE|Field guide|play|encyclopedia
CARD|Recap card|play|share`,
};
export const FUNCTIONS: readonly DeskFunction[] = GROUPS.flatMap((group) => lines[group].split('\n').map((line): DeskFunction => {
  const parts = line.split('|') as [string, string, string, string?], [code, name] = parts, late = parts[2] in LATER;
  return { code, name, group, words: (late ? parts[3] : parts[2]) ?? '', ...(late ? { later: LATER[parts[2] as keyof typeof LATER] } : {}), ...(TAKES[code] ? { takes: TAKES[code] } : {}) };
}));
const byCode = new Map(FUNCTIONS.map((f) => [f.code, f]));
export const functionOf = (code: string): DeskFunction | undefined => byCode.get(code);
