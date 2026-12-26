/** The studies the desk has. A reading says what a study shows and never what to do about it. */
import { dayOf, type Bar } from '../chart/bars.ts';
import { ago, ema, highest, lowest, mean, since, spread, stray, sum, weighted, wilder, type Block } from './blocks.ts';
import { against, began, close, crossing, gauge, held, rank, STRETCH, value, way } from './say.ts';
import type { Input, Line, Seen, Study } from './study.ts';

const length = (at: number, name = 'Length', least = 2, most = 400): Input => ({ name, at, least, most }), times = (at: number, name = 'Width'): Input => ({ name, at, least: 0.5, most: 10, step: 0.5 });
const line = (name: string, ink: Line['ink'], as: Line['as'] = 'line', shift?: number): Line => ({ name, ink, as, ...(shift === undefined ? {} : { shift }) });
const middle = (b: Bar) => (b.high + b.low + b.close) / 3;
/** Two middles that should be the same can differ by the rounding of a fraction. */
const HAIR = 1e-9;

/** Several blocks told the same number. */
const all = (...blocks: Block[]) => (x: number, keep: boolean) => blocks.map((f) => f(x, keep));
/** How far a bar reached, counted from the last close. The first bar has none before it. */
function reach(): (b: Bar, keep: boolean) => number { const before = ago(1); return (b, keep) => { const c = before(b.close, keep); return c === c ? Math.max(b.high, c) - Math.min(b.low, c) : NaN; }; }
function atr(n: number): (b: Bar, keep: boolean) => number { const far = reach(), soft = wilder(n); return (b, keep) => soft(far(b, keep), keep); }
function strength(n: number): Block { const before = ago(1), up = wilder(n), down = wilder(n); return (x, keep) => { const d = x - before(x, keep), u = up(Math.max(0, d), keep), w = down(Math.max(0, -d), keep); return u + w ? 100 * u / (u + w) : u === u ? 50 : NaN; }; }
/** Where a number stands between the lowest and the highest of its time, out of a hundred. */
const within = (x: number, low: number, high: number) => (high > low ? 100 * (x - low) / (high - low) : 50);

/** One line on the candles that averages closes in its own way. */
const average = (key: string, name: string, short: string, at: number, words: string, block: (n: number) => Block): Study => ({
  key, name, short, family: 'Trend', words: `moving average ${words}`, inputs: [length(at)], lines: [line(short, 'first')], place: 'price', as: 'price', make: (n) => { const f = block(n!); return (b, keep) => [f(b.close, keep)]; }, says: against,
});
/** Where the price is inside a band. */
function inside(s: Seen, low: number, high: number): string {
  const c = close(s), l = value(s, low), h = value(s, high);
  if (c >= h) return `above the band ${began(s, held(s, (i) => s.bars[i]!.close >= s.lines[high]![i]!))}`;
  if (c <= l) return `below the band ${began(s, held(s, (i) => s.bars[i]!.close <= s.lines[low]![i]!))}`;
  const at = (c - l) / (h - l);
  return `price ${at > 0.75 ? 'near the top' : at < 0.25 ? 'near the bottom' : at > 0.55 ? 'in the upper half' : at < 0.45 ? 'in the lower half' : 'in the middle'}, and ${s.money(h - l)} wide`;
}

/** Wilder's stop: which way it trades, where it stands for the next bar and stood for this one, the best price of the move, and how fast it closes in. */
interface Stop { way: 1 | -1; at: number; out: number; best: number; speed: number; /** The bar it last saw. */ high: number; low: number }
function follow(was: Stop, { high, low }: Bar, step: number, most: number): Stop {
  const { way } = was, up = way > 0;
  if (up ? low <= was.at : high >= was.at) {
    // It turns. The stop goes to the far end of the move that has ended, clear of the last two bars.
    const clear = (n: number) => (up ? Math.max(n, was.high, high) : Math.min(n, was.low, low)), out = clear(was.best), best = up ? low : high;
    return { way: up ? -1 : 1, at: clear(out + step * (best - out)), out, best, speed: step, high, low };
  }
  const further = up ? high > was.best : low < was.best, best = further ? (up ? high : low) : was.best, speed = further ? Math.min(most, was.speed + step) : was.speed, at = was.at + speed * (best - was.at);
  return { way, at: up ? Math.min(at, was.low, low) : Math.max(at, was.high, high), out: was.at, best, speed, high, low };
}

export const STUDIES: readonly Study[] = [
  average('SMA', 'Simple moving average', 'SMA', 50, 'ma mean', mean), average('EMA', 'Exponential moving average', 'EMA', 20, 'ma', ema), average('WMA', 'Weighted moving average', 'WMA', 20, 'ma', weighted),
  average('HMA', 'Hull moving average', 'HMA', 20, 'ma fast', (n) => { const half = weighted(Math.max(1, Math.floor(n / 2))), whole = weighted(n), last = weighted(Math.max(1, Math.floor(Math.sqrt(n)))); return (x, keep) => last(2 * half(x, keep) - whole(x, keep), keep); }),
  {
    key: 'VWMA', name: 'Volume-weighted moving average', short: 'VWMA', family: 'Trend', words: 'moving average', inputs: [length(20)], lines: [line('VWMA', 'first')], place: 'price', as: 'price',
    make: (n) => { const worth = sum(n!), volume = sum(n!); return (b, keep) => [worth(b.close * b.volume, keep) / volume(b.volume, keep)]; }, says: against,
  },
  {
    key: 'VWAP', name: 'Average price of the day', short: 'VWAP', family: 'Trend', words: 'volume weighted average price bands', inputs: [times(1, 'Bands')], lines: [line('VWAP', 'first'), line('Upper', 'soft'), line('Lower', 'soft')], fill: [2, 1], place: 'price', as: 'price', needs: 'days',
    make: (k) => {
      const start = { day: -1, bars: 0, /** Bars of the day before. */ before: 2, worth: 0, square: 0, volume: 0 };
      let kept = start;
      return (b, keep) => {
        const day = dayOf(b.time), was = kept.day === day ? kept : { ...start, day, before: kept.day < 0 ? 2 : kept.bars }, p = middle(b);
        const now = { ...was, bars: was.bars + 1, worth: was.worth + p * b.volume, square: was.square + p * p * b.volume, volume: was.volume + b.volume };
        if (keep) kept = now;
        // On bars of a day or longer it would only be the bar's own middle.
        if (now.before === 1 || !now.volume) return [NaN, NaN, NaN];
        const at = now.worth / now.volume, wide = k! * Math.sqrt(Math.max(0, now.square / now.volume - at * at));
        return [at, at + wide, at - wide];
      };
    },
    says: (s) => (Number.isNaN(value(s)) ? 'needs bars shorter than a day' : against(s)),
  },
  {
    key: 'BB', name: 'Bollinger Bands', short: 'Bands', family: 'Trend', words: 'standard deviation envelope', inputs: [length(20), times(2)], lines: [line('Middle', 'soft'), line('Upper', 'first'), line('Lower', 'first')], fill: [2, 1], place: 'price', as: 'price',
    make: (n, k) => { const f = all(mean(n!), spread(n!)); return (b, keep) => { const [m, s] = f(b.close, keep) as [number, number]; return [m, m + k! * s, m - k! * s]; }; }, says: (s) => inside(s, 2, 1),
  },
  {
    key: 'KC', name: 'Keltner Channels', short: 'Keltner', family: 'Trend', words: 'atr envelope', inputs: [length(20), length(10, 'ATR length'), times(2)], lines: [line('Middle', 'soft'), line('Upper', 'first'), line('Lower', 'first')], fill: [2, 1], place: 'price', as: 'price',
    make: (n, m, k) => { const soft = ema(n!), far = atr(m!); return (b, keep) => { const at = soft(b.close, keep), wide = k! * far(b, keep); return [at, at + wide, at - wide]; }; }, says: (s) => inside(s, 2, 1),
  },
  {
    key: 'DC', name: 'Donchian Channels', short: 'Donchian', family: 'Trend', words: 'highest lowest breakout turtle', inputs: [length(20)], lines: [line('Upper', 'first'), line('Middle', 'soft'), line('Lower', 'first')], fill: [2, 0], place: 'price', as: 'price',
    make: (n) => { const top = highest(n!), low = lowest(n!); return (b, keep) => { const h = top(b.high, keep), l = low(b.low, keep); return [h, (h + l) / 2, l]; }; },
    says: (s) => (s.bars[s.at]!.high >= value(s) ? `at its highest in ${s.inputs[0]} bars` : s.bars[s.at]!.low <= value(s, 2) ? `at its lowest in ${s.inputs[0]} bars` : inside(s, 2, 0)),
  },
  {
    key: 'ST', name: 'Supertrend', short: 'Supertrend', family: 'Trend', words: 'trailing stop atr', inputs: [length(10), times(3)], lines: [line('Supertrend', 'way')], place: 'price', as: 'price',
    make: (n, k) => {
      const far = atr(n!);
      let kept = { up: NaN, down: NaN, way: 1 as 1 | -1, close: NaN };
      return (b, keep) => {
        const wide = k! * far(b, keep), mid = (b.high + b.low) / 2;
        if (wide !== wide) return [NaN];
        // The stop under a rise only climbs, and the one over a fall only sinks, until a close goes through it.
        const down = !(mid - wide < kept.down) || kept.close < kept.down ? mid - wide : kept.down, up = !(mid + wide > kept.up) || kept.close > kept.up ? mid + wide : kept.up, turned: 1 | -1 = b.close > kept.up ? 1 : b.close < kept.down ? -1 : kept.way;
        if (keep) kept = { up, down, way: turned, close: b.close };
        return [turned > 0 ? down : up];
      };
    },
    says: (s) => { const up = close(s) >= value(s); return `${up ? 'up' : 'down'} ${began(s, held(s, (i) => { const v = s.lines[0]![i]!; return v === v && s.bars[i]!.close >= v === up; }))}. It turns at ${s.money(value(s))}`; },
  },
  {
    key: 'SAR', name: 'Parabolic SAR', short: 'SAR', family: 'Trend', words: 'stop and reverse trailing wilder', inputs: [{ name: 'Step', at: 0.02, least: 0.005, most: 0.1, step: 0.005 }, { name: 'Most', at: 0.2, least: 0.05, most: 1, step: 0.05 }], lines: [line('SAR', 'way', 'dots')], place: 'price', as: 'price',
    make: (step, most) => {
      let kept: Stop | undefined, first: Bar | undefined;
      return (b, keep) => {
        if (!first) { if (keep) first = b; return [NaN]; }
        // It begins on the side that the second bar leaves the first by.
        const down = first.low - b.low, falls = down > 0 && down > b.high - first.high, now = follow(kept ?? { way: falls ? -1 : 1, at: falls ? first.high : first.low, best: falls ? b.low : b.high, speed: step!, high: b.high, low: b.low, out: NaN }, b, step!, most!);
        if (keep) kept = now;
        return [now.out];
      };
    },
    says: (s) => { const up = close(s) >= value(s); return `under the price means up. It has been ${up ? 'up' : 'down'} ${began(s, held(s, (i) => { const v = s.lines[0]![i]!; return v === v && s.bars[i]!.close >= v === up; }))}`; },
  },
  {
    key: 'ICH', name: 'Ichimoku Cloud', short: 'Cloud', family: 'Trend', words: 'kumo tenkan kijun senkou chikou', inputs: [length(9, 'Conversion'), length(26, 'Base'), length(52, 'Span')], lines: [line('Conversion', 'first'), line('Base', 'second'), line('Span A', 'up', 'line', 25), line('Span B', 'down', 'line', 25), line('Lagging', 'soft', 'line', -25)], fill: [3, 2], place: 'price', as: 'price',
    make: (a, c, d) => {
      const half = (n: number) => { const h = highest(n), l = lowest(n); return (b: Bar, keep: boolean) => (h(b.high, keep) + l(b.low, keep)) / 2; }, fast = half(a!), base = half(c!), slow = half(d!);
      return (b, keep) => { const f = fast(b, keep), s = base(b, keep); return [f, s, (f + s) / 2, slow(b, keep), b.close]; };
    },
    says: (s) => { const a = value(s, 2, 25), b = value(s, 3, 25), c = close(s); return Number.isNaN(a + b) ? 'needs more bars' : c > Math.max(a, b) ? 'price above the cloud' : c < Math.min(a, b) ? 'price below the cloud' : 'price inside the cloud, where it says least'; },
  },
  {
    key: 'PDL', name: 'Levels of the day before', short: 'Day before', family: 'Trend', words: 'previous high low close support resistance', inputs: [], lines: [line('High', 'up'), line('Low', 'down'), line('Close', 'soft')], place: 'price', as: 'price', needs: 'days',
    make: () => {
      let kept = { day: -1, high: NaN, low: NaN, close: NaN, was: [NaN, NaN, NaN] };
      return (b, keep) => { const day = dayOf(b.time), now = kept.day === day ? { ...kept, high: Math.max(kept.high, b.high), low: Math.min(kept.low, b.low), close: b.close } : { day, high: b.high, low: b.low, close: b.close, was: [kept.high, kept.low, kept.close] }; if (keep) kept = now; return now.was; };
    },
    says: (s) => { const c = close(s); return c > value(s) ? 'above yesterday’s high' : c < value(s, 1) ? 'below yesterday’s low' : c > value(s, 2) ? 'inside yesterday’s range, above its close' : 'inside yesterday’s range, below its close'; },
  },

  { key: 'RSI', name: 'Relative strength index', short: 'RSI', family: 'Momentum', words: 'wilder overbought oversold', inputs: [length(14)], lines: [line('RSI', 'first')], place: 'pane', guides: [30, 70], span: [15, 85], as: 'plain', places: 0, make: (n) => { const f = strength(n!); return (b, keep) => [f(b.close, keep)]; }, says: (s) => gauge(s, [30, 70], STRETCH) },
  {
    key: 'STOCH', name: 'Stochastic', short: 'Stochastic', family: 'Momentum', words: 'overbought oversold k d', inputs: [length(14), length(3, 'Smooth', 1), length(3, 'Signal', 1)], lines: [line('%K', 'first'), line('%D', 'soft')], place: 'pane', guides: [20, 80], span: [0, 100], as: 'plain', places: 0,
    make: (n, k, d) => { const h = highest(n!), l = lowest(n!), soft = mean(k!), signal = mean(d!); return (b, keep) => { const top = h(b.high, keep), low = l(b.low, keep), at = soft(top === top ? within(b.close, low, top) : NaN, keep); return [at, signal(at, keep)]; }; }, says: (s) => gauge(s, [20, 80], STRETCH),
  },
  {
    key: 'SRSI', name: 'Stochastic RSI', short: 'Stoch RSI', family: 'Momentum', words: 'overbought oversold', inputs: [length(14, 'RSI length'), length(14), length(3, 'Smooth', 1), length(3, 'Signal', 1)], lines: [line('%K', 'first'), line('%D', 'soft')], place: 'pane', guides: [20, 80], span: [0, 100], as: 'plain', places: 0,
    make: (r, n, k, d) => { const rsi = strength(r!), h = highest(n!), l = lowest(n!), soft = mean(k!), signal = mean(d!); return (b, keep) => { const x = rsi(b.close, keep), top = h(x, keep), low = l(x, keep), at = soft(top === top ? within(x, low, top) : NaN, keep); return [at, signal(at, keep)]; }; }, says: (s) => gauge(s, [20, 80], STRETCH),
  },
  {
    key: 'MACD', name: 'MACD', short: 'MACD', family: 'Momentum', words: 'moving average convergence divergence', inputs: [length(12, 'Fast'), length(26, 'Slow'), length(9, 'Signal')], lines: [line('MACD', 'first'), line('Signal', 'soft'), line('Gap', 'way', 'signed')], place: 'pane', guides: [0], as: 'price',
    make: (a, c, d) => { const fast = ema(a!), slow = ema(c!), signal = ema(d!); return (b, keep) => { const f = fast(b.close, keep), at = f - slow(b.close, keep), s = signal(at, keep); return [at, s, at - s]; }; }, says: crossing,
  },
  {
    key: 'CCI', name: 'Commodity channel index', short: 'CCI', family: 'Momentum', words: 'overbought oversold', inputs: [length(20)], lines: [line('CCI', 'first')], place: 'pane', guides: [-100, 100], span: [-150, 150], as: 'plain', places: 0,
    make: (n) => { const f = all(mean(n!), stray(n!)); return (b, keep) => { const p = middle(b), [m, s] = f(p, keep) as [number, number]; return [s ? (p - m) / (0.015 * s) : s === s ? 0 : NaN]; }; }, says: (s) => gauge(s, [-100, 100], STRETCH),
  },
  { key: 'WPR', name: 'Williams %R', short: 'Williams %R', family: 'Momentum', words: 'overbought oversold', inputs: [length(14)], lines: [line('%R', 'first')], place: 'pane', guides: [-80, -20], span: [-100, 0], as: 'plain', places: 0, make: (n) => { const h = highest(n!), l = lowest(n!); return (b, keep) => { const top = h(b.high, keep), low = l(b.low, keep); return [top === top ? within(b.close, low, top) - 100 : NaN]; }; }, says: (s) => gauge(s, [-80, -20], STRETCH) },
  { key: 'ROC', name: 'Rate of change', short: 'ROC', family: 'Momentum', words: 'percent momentum', inputs: [length(10, 'Length', 1)], lines: [line('ROC', 'first')], place: 'pane', guides: [0], as: 'percent', places: 2, make: (n) => { const before = ago(n!); return (b, keep) => [(b.close / before(b.close, keep) - 1) * 100]; }, says: (s) => { const v = value(s), was = value(s, 0, 3); return `${v >= 0 ? 'up' : 'down'} on ${s.inputs[0]} bars ago, and ${Math.abs(v) > Math.abs(was) ? 'speeding up' : 'slowing'}`; } },
  {
    key: 'ADX', name: 'Trend strength, ADX with DI', short: 'ADX', family: 'Momentum', words: 'average directional index dmi wilder', inputs: [length(14)], lines: [line('ADX', 'first'), line('+DI', 'up'), line('−DI', 'down')], place: 'pane', guides: [25], span: [0, 50], as: 'plain', places: 0,
    make: (n) => {
      const h = ago(1), l = ago(1), far = reach(), wide = wilder(n!), up = wilder(n!), down = wilder(n!), soft = wilder(n!);
      return (b, keep) => {
        const u = b.high - h(b.high, keep), d = l(b.low, keep) - b.low, w = wide(far(b, keep), keep), plus = 100 * up(u === u ? (u > d && u > 0 ? u : 0) : NaN, keep) / w, minus = 100 * down(d === d ? (d > u && d > 0 ? d : 0) : NaN, keep) / w;
        return [soft(plus + minus ? 100 * Math.abs(plus - minus) / (plus + minus) : plus === plus ? 0 : NaN, keep), plus, minus];
      };
    },
    says: (s) => { const v = value(s), up = value(s, 1) > value(s, 2); return v >= 25 ? `a real trend ${up ? 'up' : 'down'}, ${way(s, 0, 5, 0.02) === 'falling' ? 'and tiring' : v >= 40 ? 'and a strong one' : 'and holding'}` : 'no clear trend yet'; },
  },
  {
    key: 'AROON', name: 'Aroon', short: 'Aroon', family: 'Momentum', words: 'since high low', inputs: [length(14)], lines: [line('Up', 'up'), line('Down', 'down')], place: 'pane', guides: [50], span: [0, 100], as: 'plain', places: 0,
    make: (n) => { const h = since(n! + 1, (a, b) => a > b), l = since(n! + 1, (a, b) => a < b); return (b, keep) => [100 * (n! - h(b.high, keep)) / n!, 100 * (n! - l(b.low, keep)) / n!]; },
    says: (s) => { const u = value(s), d = value(s, 1); return u >= 70 && d < 50 ? 'fresh highs, and no fresh lows' : d >= 70 && u < 50 ? 'fresh lows, and no fresh highs' : u >= 70 && d >= 70 ? 'fresh highs and lows, so it is swinging' : 'nothing fresh either way'; },
  },
  {
    key: 'AO', name: 'Awesome Oscillator', short: 'Awesome', family: 'Momentum', words: 'bill williams', inputs: [length(5, 'Fast'), length(34, 'Slow')], lines: [line('Awesome', 'way', 'signed')], place: 'pane', guides: [0], as: 'price',
    make: (a, c) => { const f = all(mean(a!), mean(c!)); return (b, keep) => { const [x, y] = f((b.high + b.low) / 2, keep) as [number, number]; return [x - y]; }; }, says: (s) => { const v = value(s), was = value(s, 0, 2); return `${v >= 0 ? 'buyers have the short run' : 'sellers have the short run'}, and ${Math.abs(v) >= Math.abs(was) ? 'it is building' : 'it is fading'}`; },
  },

  { key: 'ATR', name: 'Average true range', short: 'ATR', family: 'Volatility', words: 'volatility stop size', inputs: [length(14)], lines: [line('ATR', 'first')], place: 'pane', as: 'price', make: (n) => { const f = atr(n!); return (b, keep) => [f(b, keep)]; }, says: (s) => { const r = rank(s); return `a usual bar moves this much, ${r > 0.8 ? 'more than most of the last hundred' : r < 0.2 ? 'less than most of the last hundred' : 'about what it has been'}`; } },
  {
    key: 'BBW', name: 'Bollinger bandwidth', short: 'Bandwidth', family: 'Volatility', words: 'squeeze', inputs: [length(20), times(2)], lines: [line('Bandwidth', 'first')], place: 'pane', as: 'percent', places: 2,
    make: (n, k) => { const f = all(mean(n!), spread(n!)); return (b, keep) => { const [m, s] = f(b.close, keep) as [number, number]; return [200 * k! * s / m]; }; }, says: (s) => { const r = rank(s); return r < 0.1 ? 'squeezed. A quiet stretch like this often ends in a move, and does not say which way' : r > 0.9 ? 'as wide as it gets here' : `wider than ${Math.round(r * 100)} of the last hundred`; },
  },
  {
    key: 'HV', name: 'Historical volatility', short: 'Volatility', family: 'Volatility', words: 'realised realized annual standard deviation', inputs: [length(20)], lines: [line('Volatility', 'first')], place: 'pane', as: 'percent', places: 1,
    make: (n) => {
      const before = ago(1), f = spread(n!, 1);
      let gap = Infinity, last = NaN;
      return (b, keep) => {
        // The shortest wait between two bars tells how many make a year.
        const step = b.time > last ? Math.min(gap, b.time - last) : gap, moved = f(Math.log(b.close / before(b.close, keep)), keep);
        if (keep) { gap = step; last = b.time; }
        return [moved * Math.sqrt(barsInYear(step)) * 100];
      };
    },
    says: (s) => { const r = rank(s); return `a year at this pace. ${r > 0.8 ? 'Livelier than usual' : r < 0.2 ? 'Quieter than usual' : 'Usual for this name'}`; },
  },
  {
    key: 'CHOP', name: 'Choppiness Index', short: 'Choppiness', family: 'Volatility', words: 'range trend sideways', inputs: [length(14)], lines: [line('Choppiness', 'first')], place: 'pane', guides: [38.2, 61.8], span: [20, 80], as: 'plain', places: 0,
    make: (n) => { const far = reach(), walked = sum(n!), h = highest(n!), l = lowest(n!); return (b, keep) => { const w = walked(far(b, keep), keep), top = h(b.high, keep), low = l(b.low, keep); return [top > low ? 100 * Math.log10(w / (top - low)) / Math.log10(n!) : NaN]; }; }, says: (s) => { const v = value(s); return v >= 61.8 ? 'going sideways' : v <= 38.2 ? 'going one way' : 'neither sideways nor one way'; },
  },

  {
    key: 'VOL', name: 'Volume with its average', short: 'Volume', family: 'Volume', words: 'shares traded', inputs: [length(20, 'Average')], lines: [line('Volume', 'candle', 'bars'), line('Average', 'soft')], place: 'foot', as: 'shares',
    make: (n) => { const f = mean(n!); return (b, keep) => [b.volume, f(b.volume, keep)]; }, says: (s) => { const r = value(s, 0, 1) / value(s, 1, 1); return r > 1.5 ? `the last bar was ${r.toFixed(1)}× its average` : r < 0.6 ? 'lighter than its average' : 'about its average'; },
  },
  {
    key: 'RVOL', name: 'Volume against usual', short: 'Against usual', family: 'Volume', words: 'relative volume time of day participation', inputs: [length(10, 'Sessions', 2, 29)], lines: [line('Against usual', 'candle', 'bars')], place: 'pane', guides: [1], span: [0, 1.5], as: 'times', places: 2, needs: 'days',
    make: (n) => {
      // For each time of the day, the mean of what had traded by then in the sessions before this one.
      const usual = new Map<number, { f: Block; was: number }>();
      let kept = { day: -1, volume: 0 };
      return (b, keep) => {
        const day = dayOf(b.time), at = b.time - day * 86_400, volume = (kept.day === day ? kept.volume : 0) + b.volume, mine = usual.get(at) ?? { f: mean(n!), was: NaN }, before = mine.was;
        if (keep) { kept = { day, volume }; mine.was = mine.f(volume, true); usual.set(at, mine); }
        return [volume / before];
      };
    },
    says: (s) => { const v = value(s); return Number.isNaN(v) ? 'needs more sessions behind it' : `the day so far has ${v > 1.3 ? 'more' : v < 0.75 ? 'less' : 'about as much'} volume ${v > 1.3 || v < 0.75 ? 'than' : 'as'} usual by this time`; },
  },
  { key: 'OBV', name: 'On-balance volume', short: 'OBV', family: 'Volume', words: 'granville accumulation', inputs: [], lines: [line('OBV', 'first')], place: 'pane', as: 'shares', make: () => { const before = ago(1); let at = 0; return (b, keep) => { const c = before(b.close, keep), now = at + (c === c ? Math.sign(b.close - c) : 1) * b.volume; if (keep) at = now; return [now]; }; }, says: (s) => { const v = way(s, 0, 20, 0), p = close(s) - close(s, 20); return v === 'rising' && p < 0 ? 'rising while the price falls' : v === 'falling' && p > 0 ? 'falling while the price rises' : `${v}, along with the price`; } },
  {
    key: 'CMF', name: 'Chaikin Money Flow', short: 'Money flow', family: 'Volume', words: 'accumulation distribution', inputs: [length(20)], lines: [line('Money flow', 'way', 'signed')], place: 'pane', guides: [0], span: [-0.2, 0.2], as: 'plain', places: 2,
    make: (n) => { const flow = sum(n!), volume = sum(n!); return (b, keep) => [flow(b.high > b.low ? (2 * b.close - b.high - b.low) / (b.high - b.low) * b.volume : 0, keep) / volume(b.volume, keep)]; }, says: (s) => { const v = value(s); return Math.abs(v) < 0.05 ? 'bars close in the middle of their range' : v > 0 ? 'bars close near their highs, on volume' : 'bars close near their lows, on volume'; },
  },
  {
    key: 'MFI', name: 'Money Flow Index', short: 'MFI', family: 'Volume', words: 'rsi with volume overbought oversold', inputs: [length(14)], lines: [line('MFI', 'first')], place: 'pane', guides: [20, 80], span: [10, 90], as: 'plain', places: 0,
    make: (n) => { const before = ago(1), up = sum(n!), down = sum(n!); return (b, keep) => { const p = middle(b), moved = p - before(p, keep), d = Math.abs(moved) < HAIR ? 0 : moved, u = up(d === d ? (d > 0 ? p * b.volume : 0) : NaN, keep), w = down(d === d ? (d < 0 ? p * b.volume : 0) : NaN, keep); return [u + w ? 100 * u / (u + w) : u === u ? 50 : NaN]; }; }, says: (s) => gauge(s, [20, 80], STRETCH),
  },

  {
    key: 'DELTA', name: 'Delta per bar', short: 'Delta', family: 'Order flow', words: 'pressure buyers sellers aggressor', inputs: [], lines: [line('Delta', 'way', 'signed')], place: 'pane', guides: [0], as: 'shares', needs: 'sides',
    make: () => (b) => [b.bought === undefined || b.sold === undefined ? NaN : b.bought - b.sold],
    says: (s) => { const five = [0, 1, 2, 3, 4].reduce((a, i) => a + (value(s, 0, i) || 0), 0); return five ? `${five > 0 ? 'buyers paid up' : 'sellers hit bids'} over the last five bars` : 'nobody pushed over the last five bars'; },
  },
  {
    key: 'CVD', name: 'Cumulative delta', short: 'Cumulative delta', family: 'Order flow', words: 'cvd pressure buyers sellers aggressor', inputs: [], lines: [line('Cumulative delta', 'first')], place: 'pane', guides: [0], as: 'shares', needs: 'sides',
    make: () => { let kept = { day: -1, at: 0 }; return (b, keep) => { if (b.bought === undefined || b.sold === undefined) return [NaN]; const day = dayOf(b.time), at = (kept.day === day ? kept.at : 0) + b.bought - b.sold; if (keep) kept = { day, at }; return [at]; }; },
    says: (s) => { const v = value(s), was = value(s, 0, 20), p = close(s) - close(s, 20); return was !== was ? 'counted from today’s open' : v > was && p < 0 ? 'buyers paid up while the price fell. Somebody is selling to them' : v < was && p > 0 ? 'sellers hit bids while the price rose. Somebody is buying from them' : v > was ? 'buyers have paid up since twenty bars ago' : 'sellers have hit bids since twenty bars ago'; },
  },
];

/** A year has 252 sessions of 375 minutes. */
function barsInYear(gap: number): number { return !Number.isFinite(gap) ? NaN : gap >= 5 * 86_400 ? 252 / 5 : gap >= 86_400 ? 252 : 252 * Math.ceil(375 * 60 / gap); }
const KNOWN = new Map(STUDIES.map((s) => [s.key, s]));
export const studyOf = (key: string): Study | undefined => KNOWN.get(key);
