/** Write on the glass and a small neural network reads it. The network runs in a worker, on this device (reader.js). */
import { still } from '../env.ts';
import demos from './demo.json';
import readerUrl from './reader.js?url';
import { clamp, ink, local, sheet, type Frame, type Pen } from './shared.ts';

type Point = readonly [number, number];
type Stroke = Point[];
interface Read { t: string; alt: [string, number][]; other: string }
interface Leads { name: string; many: string; all: string; list: { id: string; title: string; also: string[] }[] }
const TWINS = [['o', '0'], ['1', 'l', 'i']], HELLO = /^(hi|hey|hello|namaste)$/, ANY = /^(game|games|play|playground|app|apps|fun)$/;
const IDLE = 'Go on, write', HINT = 'Messy is fine. A small AI reads it.', UNSURE = 1.6;

/** A mouse shakes: steps of even length, then each point moves toward its neighbours. The ends stay where they are. */
function steady(s: Stroke): Stroke {
  if (s.length < 4) return s;
  let out: Stroke = [s[0]!], gone = 0;
  for (let i = 1; i < s.length; i++) {
    let a = s[i - 1]!;
    const b = s[i]!;
    let l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    while (l && gone + l >= 2.5) { const k = (2.5 - gone) / l; a = [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k]; out.push(a); l = Math.hypot(b[0] - a[0], b[1] - a[1]); gone = 0; }
    gone += l;
  }
  out.push(s.at(-1)!);
  for (let n = 0; n < 3; n++) out = out.map((p, i): Point => { const a = out[i - 1], b = out[i + 1]; return a && b ? [(a[0] + 2 * p[0] + b[0]) / 4, (a[1] + 2 * p[1] + b[1]) / 4] : p; });
  return out;
}
const bounds = (list: Stroke[]) => { const x = list.flat().map((p) => p[0]), y = list.flat().map((p) => p[1]); return { x0: Math.min(...x), y0: Math.min(...y), x1: Math.max(...x), y1: Math.max(...y) }; };
/** The network sees a word as a strip 32 px tall. Gaps between letters are closed up first, and a gap far wider than the others starts a new word. */
function strips(raw: Stroke[]) {
  let list = raw.map(steady);
  if (!list.length) return [];
  const big = list.filter((s) => { const b = bounds([s]); return Math.max(b.x1 - b.x0, b.y1 - b.y0) > 5; }), a = bounds(big.length ? big : list), tall = Math.max(a.y1 - a.y0, 12);
  // A stray click is not a letter. A dot counts above the middle, where the dot of an i goes.
  if (big.length) list = list.filter((s) => big.includes(s) || (s[0]![1] < a.y0 + tall * 0.45 && s[0]![0] > a.x0 - tall * 0.4 && s[0]![0] < a.x1 + tall * 0.4));
  const groups: { s: Stroke[]; a: number; b: number }[] = [];
  for (const { s, b } of list.map((s) => ({ s, b: bounds([s]) })).sort((p, q) => p.b.x0 - q.b.x0)) { const l = groups.at(-1); if (l && b.x0 <= l.b + 1) { l.s.push(s); l.b = Math.max(l.b, b.x1); } else groups.push({ s: [s], a: b.x0, b: b.x1 }); }
  const gaps = groups.map((g, i) => (i ? g.a - groups[i - 1]!.b : 0)), mid = gaps.slice(1).sort((p, q) => p - q)[(gaps.length - 1) >> 1] ?? 0, words: Stroke[][] = [];
  let x = 0;
  groups.forEach((g, i) => {
    if (!i || (groups.length > 2 && gaps[i]! > Math.max(tall * 1.15, mid * 2.6))) { words.push([]); x = 0; }
    const word = words.at(-1)!, to = x + (word.length ? clamp(gaps[i]!, tall * 0.12, tall * 0.3) : 0);
    for (const s of g.s) word.push(s.map(([X, Y]) => [X + to - g.a, Y]));
    x = to + g.b - g.a;
  });
  return words.slice(0, 4).map(raster);
}
function raster(list: Stroke[]) {
  const LINE = 2.6, b = bounds(list), w = Math.max(b.x1 - b.x0, 1), h = Math.max(b.y1 - b.y0, 1), z = Math.min((28 - LINE) / h, (312 - LINE) / w), W = Math.ceil(w * z + LINE) + 8, top = (32 - h * z) / 2, c = document.createElement('canvas');
  c.width = W; c.height = 32;
  const x = c.getContext('2d', { willReadFrequently: true })!;
  x.lineWidth = LINE; x.lineCap = x.lineJoin = 'round';
  for (const s of list) { x.beginPath(); s.forEach((p, i) => x[i ? 'lineTo' : 'moveTo']((p[0] - b.x0) * z + 4 + LINE / 2, (p[1] - b.y0) * z + top)); if (s.length < 2) x.lineTo((s[0]![0] - b.x0) * z + 4 + LINE / 2 + 0.01, (s[0]![1] - b.y0) * z + top); x.stroke(); }
  const d = x.getImageData(0, 0, W, 32).data, px = new Float32Array(W * 32);
  for (let i = 0; i < px.length; i++) px[i] = d[i * 4 + 3]! / 255;
  return { W, px };
}

export function glass(el: HTMLElement): Frame {
  el.innerHTML = `<div class="gl pad"><p class="tip">Write a word, a letter or a number</p><button type="button" class="tapw" aria-label="Tap to write here"></button><button type="button" class="wipe">Wipe</button></div><div class="gl out"><p class="ans wait" role="status">${IDLE}</p><div class="alt">${HINT}</div></div>`;
  const leads = JSON.parse(el.dataset.leads!) as Leads, q = <T extends HTMLElement = HTMLElement>(c: string) => el.querySelector<T>(c)!;
  const pad = q('.pad'), ans = q('.ans'), alt = q('.alt'), tip = q('.tip'), wipe = q('.wipe'), s = sheet(pad), C = s.canvas;
  let strokes: Stroke[] = [], open: Stroke | null = null, last = 0, due = 0, asked = 0, idle = performance.now(), fade = 0, old: Stroke[] = [], turn = 0;
  let demo: { all: Stroke[]; done: Stroke[]; i: number; j: number; ahead: number; until: number } | null = null, reader: Worker | null = null;
  const load = () => {
    if (reader) return;
    reader = new Worker(readerUrl);
    reader.onmessage = ({ data }: MessageEvent<{ id: number; demo: boolean; words: Read[] }>) => { if (data.id === asked && (!data.demo || demo)) show(data.words, data.demo); };
  };
  new IntersectionObserver((list, o) => { if (list[0]!.isIntersecting) { load(); o.disconnect(); } }, { rootMargin: '700px' }).observe(el);
  const ask = (list: Stroke[], ghost: boolean) => { load(); reader!.postMessage({ id: ++asked, demo: ghost, strips: strips(list) }); };

  const plain = (t: string) => t.toLowerCase().replace(/[^a-z0-9]/g, '');
  const lead = (w: string) => (/^\d{1,2}$/.test(w) ? leads.list[Number(w) - 1] : (leads.list.find((p) => plain(p.title) === w || p.id === w) ?? leads.list.find((p) => p.also.includes(w))));
  const say = (t: string) => { ans.textContent = t; ans.classList.remove('wait', 'pop'); void ans.offsetWidth; if (!still) ans.classList.add('pop'); };
  const button = (text: string, kind: string, act: () => void) => { const b = document.createElement('button'); b.type = 'button'; b.className = kind; b.textContent = text; b.addEventListener('click', act); alt.append(b); };
  const link = (text: string, href: string) => { const a = document.createElement('a'); a.className = 'go'; a.href = href; a.textContent = text; alt.append(a); };
  /** Shows exactly what was read. A letter the reader was unsure about is marked, and a tap swaps it for the next best one. */
  function show(words: Read[], ghost: boolean) {
    alt.textContent = '';
    const first = words[0];
    if (!first) { say('?'); alt.textContent = 'That one beat me. Try it bigger.'; return; }
    const only = words.length === 1;
    if (only && first.t.length === 1) {
      const [next, far] = first.alt[0]!, twin = TWINS.find((g) => g.includes(first.t));
      if (twin) { say(twin[0] === 'o' ? 'o or 0' : '1, l or I'); alt.append('Same shape. Only you know.'); return; }
      if (far < UNSURE && next && !ghost) { say(`${first.t} or ${next}?`); alt.append('You tell me:'); for (const c of [first.t, next]) button(c, '', () => show([{ t: c, alt: [['', 99]], other: '' }], false)); return; }
    }
    let faint = 0;
    say('');
    words.forEach((w, k) => {
      if (k) ans.append(' ');
      [...w.t].forEach((ch, n) => {
        const [next, far] = w.alt[n] ?? ['', 99];
        if (ghost || far > UNSURE || !next || w.t.length === 1) { ans.append(ch); return; }
        faint++;
        const b = document.createElement('button');
        b.type = 'button'; b.className = 'un'; b.textContent = ch; b.setAttribute('aria-label', `${ch}, or ${next}. Tap to swap`);
        b.addEventListener('click', () => { const other = w.alt.slice(); other[n] = [ch, far]; show(words.map((v, i) => (i === k ? { ...v, t: w.t.slice(0, n) + next + w.t.slice(n + 1), alt: other } : v)), false); });
        ans.append(b);
      });
    });
    const text = words.map((w) => w.t).join(' '), to = only ? lead(text) : undefined;
    if (to) link(`Open ${to.title}`, `/p/${to.id}`);
    else if (HELLO.test(text)) alt.append('Hello to you too.');
    else if (only && (ANY.test(text) || text === plain(leads.name))) link(`See all the ${leads.many}`, leads.all);
    if (only && first.other && !ghost) { alt.append('or'); button(first.other, '', () => show([{ t: first.other, alt: [], other: first.t }], false)); }
    else if (faint && !to) alt.append(faint > 1 ? 'Tap a marked letter to swap it.' : 'Tap the marked letter to swap it.');
    if (!alt.childNodes.length) alt.append(ghost ? 'Your turn. Write over it.' : 'No autocorrect. What you write is what you get.');
  }

  const clear = () => { old = strokes.concat(demo?.done ?? []); fade = 1; strokes = []; demo = null; due = 0; asked++; wipe.classList.remove('on'); };
  const rest = () => { ans.textContent = IDLE; ans.classList.add('wait'); alt.textContent = HINT; };
  wipe.addEventListener('click', () => { clear(); rest(); idle = performance.now(); tip.classList.remove('off'); draw(0, idle); });
  pad.append(tip, wipe);
  // On a phone a tap comes first, so that a finger can still scroll the page past the glass.
  q('.tapw').addEventListener('click', () => { pad.classList.add('on'); clear(); rest(); tip.textContent = 'Now write with your finger'; });
  document.addEventListener('pointerdown', (e) => { if (!el.contains(e.target as Node) && pad.classList.contains('on')) { pad.classList.remove('on'); tip.textContent = 'Tap to write'; } });
  if (matchMedia('(hover:none)').matches) tip.textContent = 'Tap to write';
  C.addEventListener('pointerdown', (e) => {
    if (e.button > 0 || (e.pointerType === 'touch' && !pad.classList.contains('on'))) return;
    const t = performance.now();
    if (demo || (strokes.length && t - last > 6500)) clear();
    C.setPointerCapture(e.pointerId);
    open = [local(e, C)]; strokes.push(open); due = 0; asked++; idle = t;
    ans.textContent = '…'; ans.classList.add('wait'); alt.textContent = 'Take your time. I read when you stop.';
    tip.classList.add('off'); wipe.classList.add('on');
    draw(0, t); e.preventDefault();
  });
  C.addEventListener('pointermove', (e) => {
    if (!open) return;
    for (const c of e.getCoalescedEvents()) { const p = local(c, C), l = open.at(-1)!; if (Math.hypot(p[0] - l[0], p[1] - l[1]) > 1.5) open.push(p); }
    if (still) draw(0, 0);
  });
  const up = () => {
    if (!open) return;
    open = null; last = idle = performance.now(); due = last + 1100;
    if (still) setTimeout(() => { if (due && !open && performance.now() > due - 30) { due = 0; ask(strokes, false); } }, 1120);
  };
  C.addEventListener('pointerup', up); C.addEventListener('pointercancel', up);
  pad.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse' && demo) { clear(); rest(); idle = performance.now(); } });

  const path = (x: Pen, list: Stroke[], colour: string, wide: number) => {
    x.strokeStyle = colour; x.lineWidth = wide; x.lineCap = x.lineJoin = 'round';
    for (const k of list) { x.beginPath(); x.moveTo(...k[0]!); for (let i = 1; i < k.length - 1; i++) { const a = k[i]!, b = k[i + 1]!; x.quadraticCurveTo(a[0], a[1], (a[0] + b[0]) / 2, (a[1] + b[1]) / 2); } const e = k.at(-1)!; x.lineTo(e[0] + 0.01, e[1]); x.stroke(); }
  };
  /** Nobody is writing, so a ghost hand writes something, and the same network reads it. */
  function ghost(dt: number, t: number) {
    const { pen: x, w: W, h: H } = s;
    if (!demo) {
      if (still || strokes.length || t - idle < 1500 || pad.classList.contains('on') || pad.matches(':hover') && matchMedia('(hover:hover)').matches) return;
      const d = demos[turn++ % demos.length]!, z = Math.min((H - 58) / d.h, (W - 60) / d.w), X = (W - d.w * z) / 2, Y = H - 27 - d.h * z + (d.d ?? 0) * z;
      demo = { all: d.s.map((k) => k.map((p): Point => [X + p[0]! * z, Y + p[1]! * z])), done: [], i: 0, j: 0, ahead: 0, until: 0 };
      tip.classList.remove('off');
    }
    if (demo.until) { if (t > demo.until) { clear(); idle = t - 700; return; } }
    else {
      demo.ahead += dt * 440;
      while (demo.ahead > 0 && demo.i < demo.all.length) {
        const k = demo.all[demo.i]!;
        if (!demo.j) demo.done.push([k[0]!]);
        else { const a = k[demo.j - 1]!, b = k[demo.j]!; demo.ahead -= Math.hypot(b[0] - a[0], b[1] - a[1]); demo.done.at(-1)!.push(b); }
        if (++demo.j >= k.length) { demo.i++; demo.j = 0; demo.ahead -= 34; }
      }
      if (demo.i >= demo.all.length) { demo.until = t + 3600; ask(demo.all, true); }
    }
    path(x, demo.done, ink('acc-base', 0.75), W < 500 ? 4.2 : 5);
  }
  function draw(dt: number, t: number) {
    const { pen: x, w: W, h: H } = s, wide = W < 500 ? 4.2 : 5;
    if (!W) return;
    x.clearRect(0, 0, W, H);
    if (fade > 0) { fade = still ? 0 : fade - dt * 2.6; if (fade > 0) { x.save(); x.translate(0, (1 - fade) * -8); path(x, old, ink('acc-base', fade * 0.7), wide); x.restore(); } }
    ghost(dt, t);
    if (strokes.length) path(x, strokes, ink('fg'), wide);
    if (due && t > due) { due = 0; ask(strokes, false); }
    if (strokes.length && !open && t - last > 16000 && !pad.matches(':hover')) { clear(); rest(); idle = t; }
  }
  return draw;
}
