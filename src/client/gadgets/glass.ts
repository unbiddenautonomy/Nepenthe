/** Write on the glass and a small neural network reads it, following the pen stroke by stroke. The network runs in a worker, on this device (reader.js). */
import { still } from '../env.ts';
import demos from './demo.json';
import readerUrl from './reader.js?url';
import { ink, local, sheet, type Frame, type Pen } from './shared.ts';

type Point = readonly [number, number];
type Box = readonly [number, number, number, number];
/** One press of the button to its release. `at` is when it ended. */
interface Stroke { p: Point[]; at: number }
/** One thing that was read: a letter, a digit or a space, the box its ink fills, the strokes it is made of, and the part of each that is its own (from and to, 0 to 1 along the stroke). */
interface Letter { c: string; x0: number; y0: number; x1: number; y1: number; own: number[]; parts: [number, number, number][]; alt: [string, number][]; mine?: boolean }
/** Where a letter was crossed out of a word. No space is read there, for as long as it stays empty. */
interface Hole { x0: number; x1: number; at: number }
interface Leads { name: string; many: string; all: string; list: { id: string; title: string; also: string[] }[] }
const TWINS = [['o', '0'], ['1', 'l', 'i']], HELLO = /^(hi|hey|hello|namaste)$/, ANY = /^(game|games|play|playground|app|apps|fun)$/;
const IDLE = 'Go on, write', HINT = 'Messy is fine. It follows your pen.', UNSURE = 1.4;

const bounds = (p: Point[]): Box => { const x = p.map((q) => q[0]), y = p.map((q) => q[1]); return [Math.min(...x), Math.min(...y), Math.max(...x), Math.max(...y)]; };
/** How much of the shorter of two stretches lies in the other. */
const shared = (a0: number, a1: number, b0: number, b1: number) => (Math.min(a1, b1) - Math.max(a0, b0)) / Math.max(1, Math.min(a1 - a0, b1 - b0));
/** Back and forth, the way people cross a word out. */
function scribbled(p: Point[]) {
  const b = bounds(p);
  let turns = 0, way = 0, far = p[0]![0], long = 0;
  for (let i = 1; i < p.length; i++) {
    const [x, y] = p[i]!;
    long += Math.hypot(x - p[i - 1]![0], y - p[i - 1]![1]);
    if (way >= 0 ? x > far : x < far) far = x; else if (Math.abs(x - far) > 6) { turns++; way = way >= 0 ? -1 : 1; far = x; }
  }
  return turns > 4 && long > 3 * Math.hypot(b[2] - b[0], b[3] - b[1]);
}
/** How far along its stroke each point lies, 0 to 1. */
const along = (p: Point[]) => { const c = [0]; for (let i = 1; i < p.length; i++) c.push(c[i - 1]! + Math.hypot(p[i]![0] - p[i - 1]![0], p[i]![1] - p[i - 1]![1])); const all = c.at(-1) || 1; return c.map((v) => v / all); };
/** Takes some points off a stroke. What is left of it stays. */
const without = (s: Stroke, gone: (q: Point, i: number) => boolean): Stroke[] => {
  const runs: Point[][] = [[]];
  s.p.forEach((q, i) => { if (gone(q, i)) runs.push([]); else runs.at(-1)!.push(q); });
  return runs.length === 1 ? [s] : runs.filter((r) => { if (r.length < 4) return false; const [x, y, X, Y] = bounds(r); return Math.hypot(X - x, Y - y) > 9; }).map((p) => ({ p, at: s.at }));
};
/** Takes the ink inside a box off the glass. */
const erase = (list: Stroke[], [a, b, c, d]: Box) => list.flatMap((s) => without(s, (q) => q[0] > a && q[0] < c && q[1] > b && q[1] < d));
/** Takes letters off the glass, and only their own ink, also out of the middle of a stroke. `seen` is the ink as it was read. */
const strike = (list: Stroke[], seen: Stroke[], gone: Letter[], before = Infinity) => list.flatMap((s) => {
  const n = seen.indexOf(s), cut = s.at > before ? [] : gone.flatMap((l) => l.parts.filter((k) => k[0] === n)), u = cut.length ? along(s.p) : [];
  return cut.length ? without(s, (_, i) => cut.some((k) => u[i]! >= k[1] - 0.001 && u[i]! <= k[2] + 0.001)) : [s];
});

export function glass(el: HTMLElement): Frame {
  el.innerHTML = `<div class="gl pad"><p class="tip">Write a word, a few words or a number</p><div class="marks"></div><button type="button" class="tapw" aria-label="Tap to write here"></button></div><div class="gl out"><div class="tools"><button type="button" class="undo">Undo</button><button type="button" class="wipe">Wipe</button></div><p class="ans wait" role="status">${IDLE}</p><div class="alt">${HINT}</div></div>`;
  const leads = JSON.parse(el.dataset.leads!) as Leads, q = <T extends HTMLElement = HTMLElement>(c: string) => el.querySelector<T>(c)!;
  const pad = q('.pad'), ans = q('.ans'), alt = q('.alt'), tip = q('.tip'), marks = q('.marks'), tools = q('.tools'), s = sheet(pad), C = s.canvas;
  let strokes: Stroke[] = [], open: Stroke | null = null, letters: Letter[] = [], picked = -1, idle = performance.now(), last = 0, left = 0, stale = false, over = 0;
  /** Letters the visitor set by hand. They hold for as long as nothing new is written on them. */
  let pins: { c: string; x0: number; x1: number; at: number }[] = [];
  /** `sheetNo` changes whenever ink is taken away. A reading of an older sheet is dropped. */
  let shown = '', past: [Stroke[], Hole[]][] = [], holes: Hole[] = [], seen: Stroke[] = [], sent: Stroke[] = [], old: Stroke[] = [], fade = 0, turn = 0, sheetNo = 0, busy = false, wants = false;
  let demo: { all: Point[][]; done: Stroke[]; i: number; j: number; ahead: number; until: number } | null = null, reader: Worker | null = null;
  const load = () => {
    if (reader) return;
    reader = new Worker(readerUrl);
    reader.onmessage = ({ data }: MessageEvent<{ id: number; demo: boolean; more: boolean; letters: Letter[]; other: string }>) => {
      const of = sent;
      // A doubtful line is answered at once, and again after a second look.
      if (!data.more) { busy = false; if (wants) ask(); }
      if (data.id === sheetNo) { seen = of; take(data.letters, data.other); }
    };
  };
  new IntersectionObserver((list, o) => { if (list[0]!.isIntersecting) { load(); o.disconnect(); } }, { rootMargin: '700px' }).observe(el);
  /** Everything on the glass is read again after every stroke, so a late dot, cross or fix changes the letter it belongs to. */
  function ask() {
    load();
    if (busy) { wants = true; return; }
    const list = demo?.done ?? strokes;
    wants = false; busy = true;
    // New ink in a hole fills it.
    holes = holes.filter((h) => !list.some((k) => { const b = bounds(k.p); return k.at > h.at && shared(b[0], b[2], h.x0, h.x1) > 0.4; }));
    sent = list.slice();
    reader!.postMessage({ id: sheetNo, demo: !!demo, strokes: list.map((k) => k.p), holes: demo ? [] : holes.map((h) => [h.x0, h.x1]) });
  }

  const plain = (t: string) => t.toLowerCase().replace(/[^a-z0-9]/g, '');
  const lead = (w: string) => (/^\d{1,2}$/.test(w) ? leads.list[Number(w) - 1] : (leads.list.find((p) => plain(p.title) === w || p.id === w) ?? leads.list.find((p) => p.also.includes(w))));
  const button = (text: string, act: () => void, label?: string) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = text; if (label) b.setAttribute('aria-label', label); b.addEventListener('click', act); alt.append(b); };
  const link = (text: string, href: string) => { const a = document.createElement('a'); a.className = 'go'; a.href = href; a.textContent = text; alt.append(a); };
  const set = (i: number, c: string) => {
    const l = letters[i]!;
    l.alt = [[l.c, 0], ...l.alt.filter(([k]) => k !== c)]; l.c = c; l.mine = true;
    pins = pins.filter((p) => shared(p.x0, p.x1, l.x0, l.x1) < 0.5).concat({ c, x0: l.x0, x1: l.x1, at: performance.now() });
    picked = -1; show();
  };
  function take(list: Letter[], other: string) {
    // A letter set by hand stays as it was set, until there is new ink on it.
    pins = pins.filter((p) => {
      const l = list.filter((k) => k.c !== ' ').sort((a, b) => shared(p.x0, p.x1, b.x0, b.x1) - shared(p.x0, p.x1, a.x0, a.x1))[0];
      if (!l || shared(p.x0, p.x1, l.x0, l.x1) < 0.6 || l.own.some((i) => seen[i]!.at > p.at)) return false;
      if (l.c !== p.c) { l.alt = [[l.c, 0], ...l.alt.filter(([k]) => k !== p.c)]; l.c = p.c; }
      return (l.mine = true);
    });
    if (list.map((l) => l.c).join('') !== letters.map((l) => l.c).join('')) picked = -1;
    letters = list; show(other);
  }
  /** Under the ink: every letter below its own strokes, a line as wide as the letter, and a mark for every space. */
  function label() {
    const unsure = (l: Letter) => !l.mine && !!l.alt[0] && l.alt[0][1] < UNSURE && !demo;
    // A second look that changes nothing leaves the marks alone, so a tap on one is never lost.
    const now = `${letters.map((l) => [l.c, l.x0, l.x1, unsure(l)]).join()} ${picked} ${!!demo}`;
    if (now === shown && marks.firstChild) return;
    shown = now; marks.textContent = '';
    // Joined letters lean over each other, so the line between two of them is drawn halfway, and never to the left of the one before.
    const edge: number[] = [];
    letters.forEach((l, i) => { const a = letters[i - 1]; edge.push(!a ? -1e9 : a.c === ' ' || l.c === ' ' ? edge[i - 1]! : Math.max(edge[i - 1]! + 9, (a.x1 + l.x0) / 2)); });
    let end = 0;
    letters.forEach((l, i) => {
      const a = letters[i - 1], b = letters[i + 1], space = l.c === ' ', m = document.createElement(space ? 'span' : 'button');
      const x0 = space ? a!.x1 + 5 : Math.max(end, l.x0, edge[i]! + 1), x1 = space ? b!.x0 - 5 : b && b.c !== ' ' ? Math.min(l.x1, edge[i + 1]! - 1) : l.x1;
      const w = Math.max(x1 - x0, 9), at = Math.max(end, (x0 + x1 - w) / 2);
      end = at + w;
      m.className = space ? 'mk sp' : `mk${i === picked ? ' on' : ''}${unsure(l) ? ' un' : ''}`;
      m.style.cssText = `left:${at.toFixed(1)}px;width:${w.toFixed(1)}px`;
      if (!space) { m.textContent = l.c; (m as HTMLButtonElement).type = 'button'; m.setAttribute('aria-label', `Read as ${l.c}. Tap to change it`); m.addEventListener('click', () => { if (!demo) { picked = picked === i ? -1 : i; show(); } }); }
      marks.append(m);
    });
  }
  /** Shows exactly what was read. */
  function show(other = '') {
    const text = letters.map((l) => l.c).join(''), before = ans.textContent, mine = !demo;
    label();
    alt.textContent = '';
    ans.classList.remove('wait', 'pop');
    ans.classList.toggle('long', text.length > 13);
    if (!text) { ans.textContent = '?'; alt.textContent = 'That one beat me. Try it bigger.'; return; }
    ans.textContent = text;
    if (!still && text !== before) { void ans.offsetWidth; ans.classList.add('pop'); }
    if (picked >= 0) {
      const l = letters[picked]!;
      alt.append(`Not ${/[aefhilmnorsx8]/.test(l.c) ? 'an' : 'a'} ${l.c}?`);
      for (const [c] of l.alt.slice(0, 4)) button(c, () => set(picked, c), `Change it to ${c}`);
      return;
    }
    if (letters.length === 1 && !letters[0]!.mine) {
      const l = letters[0]!, twin = TWINS.find((g) => g.includes(l.c));
      if (twin) { ans.textContent = twin[0] === 'o' ? 'o or 0' : '1, l or I'; alt.append('Same shape. Only you know.'); return; }
    }
    const to = text.includes(' ') ? (lead(plain(text)) ?? undefined) : lead(text), faint = letters.some((l) => !l.mine && l.alt[0] && l.alt[0][1] < UNSURE);
    if (to) link(`Open ${to.title}`, `/p/${to.id}`);
    else if (HELLO.test(text)) alt.append('Hello to you too.');
    else if (ANY.test(text) || plain(text) === plain(leads.name)) link(`See all the ${leads.many}`, leads.all);
    else if (other && mine && !letters.some((l) => l.mine)) {
      // The second reading. Of several words only the one in doubt is offered.
      const a = text.split(' '), b = other.split(' '), odd = b.filter((w, i) => w !== a[i]);
      alt.append('or');
      button(a.length === b.length && odd.length === 1 ? odd[0]! : other, () => { const to = lead(other) ?? lead(plain(other)); ans.textContent = other; alt.textContent = to ? '' : 'Taken.'; if (to) link(`Open ${to.title}`, `/p/${to.id}`); });
    }
    else if (faint && mine) alt.append('Tap a dotted letter to change it.');
    else alt.append(mine ? 'Write over a letter to fix it, or scribble it out.' : 'Your turn. Write over it.');
  }

  const clear = () => { old = strokes.concat(demo?.done ?? []); fade = 1; strokes = []; holes = []; letters = []; pins = []; past = []; picked = -1; demo = null; sheetNo++; marks.textContent = ''; tools.classList.remove('on'); };
  const rest = () => { ans.textContent = IDLE; ans.classList.add('wait'); ans.classList.remove('long'); alt.textContent = HINT; tip.classList.remove('off'); };
  const again = () => { if (strokes.length) ask(); else { clear(); rest(); } };
  q('.wipe').addEventListener('click', () => { clear(); rest(); idle = performance.now(); draw(0, idle); });
  q('.undo').addEventListener('click', () => { const was = past.pop(); if (!was) return; [strokes, holes] = was; sheetNo++; idle = performance.now(); again(); draw(0, idle); });
  pad.append(tip, marks);
  // On a phone a tap comes first, so that a finger can still scroll the page past the glass.
  q('.tapw').addEventListener('click', () => { pad.classList.add('on'); clear(); rest(); tip.textContent = 'Now write with your finger'; });
  document.addEventListener('pointerdown', (e) => { if (!el.contains(e.target as Node) && pad.classList.contains('on')) { pad.classList.remove('on'); tip.textContent = 'Tap to write'; } });
  if (matchMedia('(hover:none)').matches) tip.textContent = 'Tap to write';
  // Whoever goes away and comes back later starts on clean glass.
  el.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') left = performance.now(); });
  el.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse' && left && performance.now() - left > 5000) stale = true; });
  C.addEventListener('pointerdown', (e) => {
    if (e.button > 0 || (e.pointerType === 'touch' && !pad.classList.contains('on'))) return;
    const t = performance.now();
    if (demo || (strokes.length && (stale || (e.pointerType === 'touch' && t - last > 9000)))) clear();
    stale = false;
    C.setPointerCapture(e.pointerId);
    past.push([strokes, holes]); strokes = strokes.concat(open = { p: [local(e, C)], at: t }); idle = t;
    if (strokes.length === 1) { ans.textContent = '…'; ans.classList.add('wait'); alt.textContent = 'I read along as you write.'; }
    tip.classList.add('off'); tools.classList.add('on');
    draw(0, t); e.preventDefault();
  });
  C.addEventListener('pointermove', (e) => {
    if (!open) return;
    for (const c of e.getCoalescedEvents()) { const p = local(c, C), l = open.p.at(-1)!; if (Math.hypot(p[0] - l[0], p[1] - l[1]) > 1.2) open.p.push(p); }
    if (still) draw(0, 0);
  });
  /** What the last stroke did: crossed something out, went over a letter to fix it, or simply wrote. */
  function mend(k: Stroke) {
    const now = k.at, b = bounds(k.p), before = strokes.filter((o) => o !== k);
    // A letter that is mostly crossed out goes whole, and takes nothing of its neighbours with it. Without one, the ink under the marks goes.
    const hit = (l: Letter) => { const q = l.parts.flatMap(([n, from, to]) => { const s = seen[n], u = s ? along(s.p) : []; return s && before.includes(s) ? s.p.filter((_, i) => u[i]! >= from && u[i]! <= to) : []; }), wide = q.filter(([x]) => x > b[0] && x < b[2]); return q.length > 0 && wide.length > q.length * 0.6 && wide.filter(([, y]) => y > b[1] && y < b[3]).length > q.length * 0.3; };
    const gone = scribbled(k.p) ? letters.filter((l) => l.c !== ' ' && hit(l)) : [];
    if (gone.length || (scribbled(k.p) && before.some((s) => s.p.filter(([x, y]) => x > b[0] && x < b[2] && y > b[1] && y < b[3]).length > s.p.length * 0.3))) {
      const box: Box = [b[0] - 3, b[1] - 3, b[2] + 3, b[3] + 3];
      strokes = gone.length ? strike(before, seen, gone).flatMap((s) => (seen.some((o) => o === s || o.at === s.at) ? [s] : erase([s], box))) : erase(before, box);
      for (let i = 0; i < letters.length; i++) {
        if (!gone.includes(letters[i]!)) continue;
        let j = i;
        while (gone.includes(letters[j + 1]!)) j++;
        const a = letters[i - 1], z = letters[j + 1];
        if (a && z && a.c !== ' ' && z.c !== ' ' && z.x0 > a.x1) holes = holes.concat({ x0: a.x1, x1: z.x0, at: now });
        i = j;
      }
      return;
    }
    const latest = Math.max(0, ...before.map((o) => o.at));
    for (const l of letters) {
      if (l.c === ' ') continue;
      const age = now - Math.max(...l.own.map((i) => seen[i]?.at ?? now)), newest = l.own.some((i) => seen[i]?.at === latest), w = l.x1 - l.x0, h = l.y1 - l.y0;
      if (age < (newest ? 5000 : 2200) || shared(b[0], b[2], l.x0, l.x1) < 0.65 || shared(b[1], b[3], l.y0, l.y1) < 0.65 || b[3] - b[1] < h * 0.55 || b[2] - b[0] < w * 0.45 || b[2] - b[0] > w * 2.2) continue;
      // A second letter written over soon after the first is a new word on top of the old one.
      const word = over && now - over < 4000;
      strokes = word ? strokes.filter((o) => o.at > over - 1500) : strike(before, seen, [l], now - 2000).concat(k);
      over = now;
      return;
    }
  }
  const up = () => {
    if (!open) return;
    const k = open;
    open = null; last = idle = k.at = performance.now();
    const was = strokes;
    mend(k);
    if (strokes !== was) sheetNo++; // ink was taken away, so what is being read now no longer counts
    again();
    if (still) draw(0, idle);
  };
  C.addEventListener('pointerup', up); C.addEventListener('pointercancel', up);
  pad.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse' && demo) { clear(); rest(); idle = performance.now(); } });

  const path = (x: Pen, list: Stroke[], colour: string, wide: number) => {
    x.strokeStyle = colour; x.lineWidth = wide; x.lineCap = x.lineJoin = 'round';
    for (const { p: k } of list) { x.beginPath(); x.moveTo(...k[0]!); for (let i = 1; i < k.length - 1; i++) { const a = k[i]!, b = k[i + 1]!; x.quadraticCurveTo(a[0], a[1], (a[0] + b[0]) / 2, (a[1] + b[1]) / 2); } const e = k.at(-1)!; x.lineTo(e[0] + 0.01, e[1]); x.stroke(); }
  };
  /** Nobody is writing, so a ghost hand writes something, and the same network reads it stroke by stroke. */
  function ghost(dt: number, t: number) {
    const { pen: x, w: W, h: H } = s;
    if (!demo) {
      if (still || strokes.length || t - idle < 1500 || pad.classList.contains('on') || pad.matches(':hover') && matchMedia('(hover:hover)').matches) return;
      const d = demos[turn++ % demos.length]!, z = Math.min((H - 84) / d.h, (W - 60) / d.w), X = (W - d.w * z) / 2, Y = 34;
      demo = { all: d.s.map((k) => k.map((p): Point => [X + p[0]! * z, Y + p[1]! * z])), done: [], i: 0, j: 0, ahead: 0, until: 0 };
      tip.classList.remove('off');
    }
    if (demo.until) { if (t > demo.until) { clear(); idle = t - 700; return; } }
    else {
      demo.ahead += dt * 440;
      while (demo.ahead > 0 && demo.i < demo.all.length) {
        const k = demo.all[demo.i]!;
        if (!demo.j) demo.done.push({ p: [k[0]!], at: t });
        else { const a = k[demo.j - 1]!, b = k[demo.j]!; demo.ahead -= Math.hypot(b[0] - a[0], b[1] - a[1]); demo.done.at(-1)!.p.push(b); }
        if (++demo.j >= k.length) { demo.i++; demo.j = 0; demo.ahead -= 34; ask(); }
      }
      if (demo.i >= demo.all.length) demo.until = t + 4200;
    }
    path(x, demo.done, ink('acc-base', 0.75), W < 500 ? 3.8 : 4.6);
  }
  function draw(dt: number, t: number) {
    const { pen: x, w: W, h: H } = s, wide = W < 500 ? 3.8 : 4.6;
    if (!W) return;
    x.clearRect(0, 0, W, H);
    if (fade > 0) { fade = still ? 0 : fade - dt * 2.6; if (fade > 0) { x.save(); x.translate(0, (1 - fade) * -8); path(x, old, ink('acc-base', fade * 0.7), wide); x.restore(); } }
    ghost(dt, t);
    if (strokes.length) path(x, strokes, ink('fg'), wide);
    if (strokes.length && !open && t - last > 20000 && !el.matches(':hover')) { clear(); rest(); idle = t; }
  }
  return draw;
}
