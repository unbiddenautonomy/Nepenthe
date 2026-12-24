/** A plain page for looking at the crowd. It is a test tool, not the newsroom's interface. */
import { DAY_TICKS, OPEN_PRICE, openDay, RULESET, STARTING_CASH, TICKERS, type Market, type Ticker } from '../src/index.ts';

const DAYS = ['monday', 'tuesday', 'wednesday'], SPEEDS = [0, 1, 5, 30], SAMPLE = 2;
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const money = (cents: number) => (cents / 100).toLocaleString('en', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const count = (n: number) => n.toLocaleString('en');

let seed = DAYS[0]!, ticker: Ticker = 'CLUB', speed = 1, owed = 0, then = 0;
let market: Market, paths: Record<Ticker, number[]>;
let marks: { tick: number; ticker: Ticker; way: number }[] = [];

function start(day: string) {
  seed = day; owed = 0; marks = [];
  market = openDay({ ruleset: RULESET, seed, wire: 'normal' });
  paths = Object.fromEntries(TICKERS.map((t) => [t.id, [OPEN_PRICE]])) as unknown as typeof paths;
}

function advance(ticks: number) {
  for (; ticks > 0 && market.view.tick < DAY_TICKS; ticks--) {
    market.step(1);
    if (market.view.tick % SAMPLE === 0) for (const { id } of TICKERS) { const q = market.view.quote(id); paths[id].push((q.bid + q.ask) / 2); }
  }
}

function choice<T>(box: string, options: readonly T[], label: (o: T) => string, chosen: () => T, choose: (o: T) => void) {
  const buttons = options.map((o) => {
    const b = document.createElement('button');
    b.textContent = label(o);
    b.onclick = () => { choose(o); mark(); draw(); };
    $(box).append(b);
    return b;
  });
  const mark = () => buttons.forEach((b, i) => b.setAttribute('aria-pressed', String(options[i] === chosen())));
  mark();
}

/** Draws samples from..to of the path across the full width. The scale never zooms in past `least` cents. */
function chart(id: string, from: number, to: number, least: number) {
  const canvas = $<HTMLCanvasElement>(id), ratio = devicePixelRatio, w = canvas.clientWidth, h = canvas.clientHeight;
  if (canvas.width !== Math.round(w * ratio) || canvas.height !== Math.round(h * ratio)) { canvas.width = Math.round(w * ratio); canvas.height = Math.round(h * ratio); }
  const g = canvas.getContext('2d')!, path = paths[ticker], end = Math.min(to, path.length - 1);
  g.setTransform(ratio, 0, 0, ratio, 0, 0);
  g.clearRect(0, 0, w, h);
  let lo = Infinity, hi = -Infinity;
  for (let i = from; i <= end; i++) { lo = Math.min(lo, path[i]!); hi = Math.max(hi, path[i]!); }
  const spare = Math.max(0, least - (hi - lo)) / 2, bottom = lo - spare, range = hi - lo + 2 * spare, right = w - 56;
  const x = (i: number) => ((i - from) / (to - from)) * right, y = (p: number) => h - 10 - ((p - bottom) / range) * (h - 20);
  g.font = '12px system-ui, sans-serif'; g.fillStyle = '#555'; g.strokeStyle = '#ddd'; g.lineWidth = 1;
  for (const f of [0, 0.5, 1]) {
    const p = bottom + f * range;
    g.beginPath(); g.moveTo(0, y(p)); g.lineTo(right, y(p)); g.stroke();
    g.fillText(money(p), right + 6, y(p) + 4);
  }
  g.strokeStyle = '#222'; g.lineWidth = 1.5; g.beginPath();
  for (let i = from; i <= end; i++) g.lineTo(x(i), y(path[i]!));
  g.stroke();
  g.fillStyle = '#222';
  for (const m of marks) {
    const i = Math.ceil(m.tick / SAMPLE);
    if (m.ticker !== ticker || i < from || i > end) continue;
    const px = x(i), py = y(path[i]!) + m.way * 14;
    g.beginPath(); g.moveTo(px, py - m.way * 9); g.lineTo(px - 5, py); g.lineTo(px + 5, py); g.fill();
  }
}

const rows = (cells: string[][], tag = 'td') => cells.map((r) => `<tr>${r.map((c) => `<${tag}>${c}</${tag}>`).join('')}</tr>`).join('');

function draw() {
  const { view } = market, q = view.quote(ticker), account = view.account(), now = Math.floor(view.tick / SAMPLE), move = (q.last / q.open - 1) * 100, s = Math.floor(view.tick / 10);
  $('price').textContent = `${ticker} ${money(q.last)}`;
  $('facts').textContent = `${move >= 0 ? '▲' : '▼'} ${Math.abs(move).toFixed(2)}% today · ${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')} of 6:00 · ${count(q.volume)} shares`;
  const first = Math.max(0, now - 600 / SAMPLE);
  chart('minute', first, first + 600 / SAMPLE, 30);
  chart('day', 0, DAY_TICKS / SAMPLE, 60);
  const level = (l: { px: number; qty: number } | undefined, bid: boolean) => (l ? (bid ? [count(l.qty), money(l.px), ''] : ['', money(l.px), count(l.qty)]) : ['', '', '']);
  const five = [0, 1, 2, 3, 4];
  $('ladder').innerHTML = rows([['Bids', 'Price', 'Offers']], 'th') + rows(five.map((i) => level(q.asks[4 - i], false)))
    + `<tr class="mid"><td colspan="3">${q.ask - q.bid} cents apart</td></tr>` + rows(five.map((i) => level(q.bids[i], true)));
  const tape = view.trades(ticker, Math.max(0, view.tick - 200)).slice(-14).reverse();
  $('tape').innerHTML = rows([['', 'Price', 'Shares']], 'th') + rows(Array.from({ length: 14 }, (_, i) => { const t = tape[i]; return t ? [t.side === 'buy' ? '▲' : '▼', money(t.px), count(t.qty)] : ['', '', '']; }));
  const worth = account.cash + TICKERS.reduce((a, t) => a + account.shares[t.id] * view.quote(t.id).last, 0), gain = worth - STARTING_CASH, last = account.orders.at(-1);
  $('account').textContent = `You hold ${count(account.shares[ticker])} ${ticker}. Profit so far: ${gain < 0 ? '−' : ''}$${money(Math.abs(gain))}.${last?.state === 'refused' ? ' That last order was refused: it was more than the account can cover.' : ''}`;
}

function frame(at: number) {
  owed = Math.min(owed + ((at - then) / 100) * speed, 400);
  then = at;
  const whole = Math.floor(owed);
  if (whole > 0) { owed -= whole; if (speed && market.view.tick < DAY_TICKS) { advance(whole); draw(); } }
  requestAnimationFrame(frame);
}

start(seed);
choice('days', DAYS, (d) => `Day ${DAYS.indexOf(d) + 1}`, () => seed, start);
choice('tickers', TICKERS.map((t) => t.id), (t) => t, () => ticker, (t) => { ticker = t; });
choice('speeds', SPEEDS, (s) => (s ? `${s}×` : 'Pause'), () => speed, (s) => { speed = s; });
for (const [side, qty] of [['buy', 500], ['sell', 500], ['buy', 5000], ['sell', 5000]] as const) {
  const b = document.createElement('button');
  b.textContent = `${side === 'buy' ? 'Buy' : 'Sell'} ${count(qty)}`;
  b.onclick = () => {
    if (market.view.tick >= DAY_TICKS) return;
    marks.push({ tick: market.view.tick, ticker, way: side === 'buy' ? 1 : -1 });
    market.submit({ type: 'order', ticker, side, kind: 'market', qty });
    advance(1); draw();
  };
  $('orders').append(b);
}
// Open on a day already a minute old, so there is something to see.
advance(600); draw();
addEventListener('resize', draw);
requestAnimationFrame((at) => { then = at; frame(at); });
