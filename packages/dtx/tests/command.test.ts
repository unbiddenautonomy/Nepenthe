import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { Instrument } from '../src/contract/feed.ts';
import { hits, orderIn, wordsOf, type Hit } from '../src/desk/command.ts';
import { FUNCTIONS, functionOf, GROUPS } from '../src/desk/functions.ts';
import { ACTION_NAMES, ACTIONS, actionOn, pressed, written } from '../src/desk/keys.ts';
import { KINDS, SPACES } from '../src/desk/spaces.ts';
import { fileName, timeText, toText } from '../src/desk/table.ts';
import { deskOf } from './help.ts';
import { COMPANIES } from '@nepenthe/market-core';

const instruments: readonly Instrument[] = deskOf('command', undefined, COMPANIES.map((c) => c.id)).feed.about.instruments;
const known = { instruments, now: 'RELIANCE', spaces: SPACES };
const says = (h: Hit | undefined): string => (!h ? 'nothing' : h.do === 'name' ? `${h.id}${h.interval ? ` ${h.interval}` : ''}` : h.do === 'function' ? `${h.of.code}${h.id ? ` of ${h.id}` : ''}${h.interval ? ` ${h.interval}` : ''}` : h.do === 'space' ? `space ${h.at}` : h.do === 'order' ? JSON.stringify(h.order) : h.do);
const first = (text: string) => says(hits(text, known)[0]);

test('there are 111 functions, in the plan’s ten groups, and every pane but one opens from one', () => {
  assert.deepEqual(GROUPS.map((g) => FUNCTIONS.filter((f) => f.group === g).length), [11, 9, 17, 7, 10, 7, 14, 19, 7, 10]);
  assert.equal(new Set(FUNCTIONS.map((f) => f.code)).size, 111);
  assert.deepEqual(FUNCTIONS.filter((f) => !f.later !== !!f.takes).map((f) => f.code), [], 'what can be opened says what may be typed beside it');
  assert.deepEqual(Object.keys(KINDS).filter((k) => !functionOf(k) || functionOf(k)!.later), ['SOON']);
});

test('the line finds a name, a function, or both, in plain words and with a slip', () => {
  for (const [text, want] of [
    ['RELIANCE', 'RELIANCE'], ['reliance™', 'RELIANCE'], ['RELIANCE-TM', 'RELIANCE'], ['relaince', 'RELIANCE'], ['infosys', 'INFY'], ['hdfc bank', 'HDFCBANK'], ['tata steel', 'TATASTEEL'], ['m&m', 'M&M'], ['bajaj-auto', 'BAJAJ-AUTO'], ['nifty bank', 'BANKNIFTY'],
    ['INFY GP', 'GP of INFY'], ['GP INFY', 'GP of INFY'], ['infy gp 15m', 'GP of INFY 15m'], ['tcs 1d', 'TCS 1d'], ['itc daily', 'ITC 1d'], ['NIFTY CHAIN', 'CHAIN of NIFTY'], ['titan q', 'Q of TITAN'],
    ['option chain', 'CHAIN'], ['positions', 'POS'], ['shortcuts', 'KEYS'], ['time and sales', 'TAPE'], ['charts', 'space 2'], ['layouts', 'LAY'], ['', 'nothing'], ['zzzz', 'nothing'],
  ] as const) assert.equal(first(text), want, text);
  assert.ok(hits('b', known).some((h) => h.do === 'name' && h.id === 'BEL'), 'a side alone may be the start of a name');
  assert.ok(hits('tata', known).every((h) => h.do === 'name'), 'TATA is not a slip for DATA');
  assert.ok(hits('bank', known).length > 3 && hits('bank', known, 3).length === 3);
});

test('a study or a lens can be typed, and its lengths with it', () => {
  const chart = { ...known, lenses: ['My own'] }, top = (text: string) => { const h = hits(text, chart)[0]; return h?.do === 'study' ? [h.key, ...(h.with ?? [])].join(' ') : h?.do === 'lens' ? `lens ${h.name}` : says(h); };
  for (const [text, want] of [['rsi', 'RSI'], ['ema 50', 'EMA 50'], ['macd 5 35 5', 'MACD 5 35 5'], ['rsi 9999', 'RSI 400'], ['bollinger bands', 'BB'], ['supertrend', 'ST'], ['lens trend', 'lens Trend'], ['momentum', 'lens Momentum'], ['my own', 'lens My own'], ['CMP TCS', 'CMP of TCS'], ['INFY', 'INFY'], ['indicators', 'IND']] as const) assert.equal(top(text), want, text);
  assert.ok(hits('rsi', known).every((h) => h.do !== 'study'), 'nothing looks for studies where there is no chart');
});

test('an order can be typed whole', () => {
  const order = (text: string) => orderIn(wordsOf(text), known);
  assert.deepEqual(order('B RELIANCE 100 @ 1298.50'), { instrument: 'RELIANCE', side: 'buy', type: 'limit', qty: 100, price: 129_850 });
  assert.deepEqual(order('b infy 50 mkt'), { instrument: 'INFY', side: 'buy', type: 'market', qty: 50 });
  assert.deepEqual(order('SELL 1,200 ITC@280.5 CNC'), { instrument: 'ITC', side: 'sell', type: 'limit', qty: 1200, price: 28_050, product: 'delivery' });
  assert.deepEqual(order('S TITAN 20 SL 3400'), { instrument: 'TITAN', side: 'sell', type: 'stop', qty: 20, trigger: 340_000 });
  assert.deepEqual(order('S TITAN 20 SL 3400 @ 3395 mis'), { instrument: 'TITAN', side: 'sell', type: 'stop limit', qty: 20, price: 339_500, trigger: 340_000, product: 'intraday' });
  assert.deepEqual(order('buy 10 1300 ioc'), { instrument: 'RELIANCE', side: 'buy', type: 'limit', qty: 10, price: 130_000, validity: 'now' });
  assert.deepEqual([order('b'), order('buy bel')], [{ instrument: 'RELIANCE', side: 'buy', type: 'market' }, { instrument: 'BEL', side: 'buy', type: 'market' }]);
  assert.deepEqual([order('buy the dip now please'), order('infy 50'), order('b infy 50 1300 1400')], [undefined, undefined, undefined]);
  assert.equal(first('B INFY 50 MKT'), '{"instrument":"INFY","side":"buy","type":"market","qty":50}');
});

test('an alert and a scan can be asked for by typing', () => {
  const at = (text: string) => { const [h] = hits(text, { ...known, scans: ['Quiet banks'] }); return h?.do === 'alert' ? `${h.id} at ${h.px}` : h?.do === 'scan' ? h.scan : says(h); };
  assert.equal(at('ALERT INFY 1500'), 'INFY at 150000');
  assert.equal(at('alert hdfc bank 901.05'), 'HDFCBANK at 90105');
  assert.equal(at('alert 1450'), 'RELIANCE at 145000', 'the name in hand, when none is typed');
  assert.equal(at('alert'), 'ALERT'); assert.equal(at('alerts'), 'ALERT'); assert.equal(at('alert infy'), 'ALERT of INFY');
  assert.equal(at('scan breaking out'), 'Breaking out'); assert.equal(at('breaking out'), 'Breaking out'); assert.equal(at('scan quiet'), '+Quiet banks'); assert.equal(at('scan'), 'SCAN');
  assert.ok(!hits('breaking out', known).some((h) => h.do === 'scan'), 'scans are looked for only where they can be opened');
});

test('a key does one thing, and its name on the screen follows the computer', () => {
  assert.equal(new Set(ACTION_NAMES.map((a) => ACTIONS[a][0])).size, ACTION_NAMES.length);
  const e = (key: string, more = {}) => ({ key, ctrlKey: false, metaKey: false, shiftKey: false, altKey: false, ...more });
  assert.deepEqual([pressed(e('B', { shiftKey: true })), pressed(e('B')), pressed(e('?', { shiftKey: true })), pressed(e(' ')), pressed(e('k', { metaKey: true })), pressed(e('Shift')), pressed(e('b', { altKey: true }))], ['Shift+b', 'b', '?', 'Space', 'Mod+k', undefined, undefined]);
  assert.deepEqual([actionOn('b', {}), actionOn('b', { buy: 'n' }), actionOn('n', { buy: 'n' })], ['buy', undefined, 'buy']);
  assert.deepEqual([written('Mod+Shift+ArrowLeft', false), written('Mod+z', true)], ['Ctrl Shift ←', '⌘ Z']);
});

test('a pane’s numbers go to a file or a spreadsheet with the mark written out', () => {
  const rows = { title: 'RELIANCE chart, 1m', heads: [{ name: 'Name', as: 'name' }, { name: 'Last', as: 'price' }, { name: 'Shares', as: 'count' }, { name: 'Time', as: 'time' }, { name: 'Note', as: 'text' }] as const, rows: [['M&M', 389_630, 1200, 1_798_104_600, '=1+1, "x"'], ['ITC', 5, -3, 86_400, 'plain']] };
  const table = { ...rows, heads: [...rows.heads] };
  assert.equal(toText(table, true, ','), `Name,Last,Shares,Time,Note\nM&M-TM,3896.30,1200,${timeText(1_798_104_600)},"'=1+1, ""x"""\nITC-TM,0.05,-3,1970-01-02,plain`);
  assert.equal(toText(table, false, '\t').split('\n')[2], 'ITC\t0.05\t-3\t1970-01-02\tplain');
  assert.deepEqual([fileName(rows.title, true), fileName(rows.title, false)], ['RELIANCE-chart-1m-TM.csv', 'RELIANCE-chart-1m.csv']);
});

test('an order may carry its stop, its target and the rupees to risk', () => {
  const limit = { instrument: 'RELIANCE', side: 'buy', type: 'limit', price: 129850 };
  assert.deepEqual(orderIn(wordsOf('b reliance 100 @ 1298.50 exit 1290 tgt 1,315'), known), { ...limit, qty: 100, exits: { stop: 129000, target: 131500 } });
  assert.deepEqual(orderIn(wordsOf('B RELIANCE @ 1298.50 EXIT 1290 RISK 5000'), known), { ...limit, exits: { stop: 129000 }, risk: 500000 });
  // SL is the exchange's own word for a trigger, and stays that.
  assert.equal(orderIn(wordsOf('BUY 20 RELIANCE SL 1300'), known)?.trigger, 130000);
});
