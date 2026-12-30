/**
 * The drawing sheet. A tap on an empty square puts a point there, and it joins its nearest neighbours by itself. A tap
 * on a point and then on another changes how the two are joined, a tap on a spring makes it a muscle or a plain one,
 * and a point can be dragged. A finger hides what it touches, so lines run from the square to all four edges.
 */
import { frameOf, PROBLEMS, problemsWith, type Body } from '../core/body.ts';
import { addPoint, BLANK, cycleJoin, hitAt, movePoint, pointAt, removePoint, removeSpring, springBetween, standsOn, toggleMuscle, type Draft, type Hit } from '../core/draft.ts';
import { pushOf } from '../core/gait.ts';
import { SPEC } from '../core/spec.ts';
import { standsFor, wobble } from '../core/wobble.ts';
import { alike, HOME, type World } from '../core/world.ts';
import { closest } from '../zoo/animals.ts';
import ODDS from '../zoo/odds.json' with { type: 'json' };
import { TOUCH } from './look.ts';

const { grid: GRID } = SPEC.body, NS = 'http://www.w3.org/2000/svg', EDGE = 0.9, SIDE = GRID - 1 + 2 * EDGE;
const make = (name: string, set: Record<string, string | number>): SVGElement => { const e = document.createElementNS(NS, name); for (const [k, v] of Object.entries(set)) e.setAttribute(k, String(v)); return e; };
const up = (y: number) => GRID - 1 - y, many = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;
type Picked = { on: 'point'; point: number } | { on: 'spring'; spring: number } | null;

export interface EditorParts { sheet: HTMLDialogElement; grid: SVGSVGElement; says: HTMLElement; needs: HTMLElement; /** Its feet, its push, the animal that this is closest to, and whether it stands by itself. */ facts: readonly HTMLElement[]; undo: HTMLButtonElement; remove: HTMLButtonElement; clear: HTMLButtonElement; teach: HTMLButtonElement; close: HTMLButtonElement }

export class Editor {
  #parts: EditorParts; #livesIn: (body: Body) => Pick<World, 'limits' | 'pull'>; #ink: SVGElement; #draft: Draft = BLANK; #before: Draft[] = []; #picked: Picked = null; #shaky = -1;
  /** Where the keyboard is, and the square under a finger. */
  #cursor = { x: 7, y: 7 }; #aim: { x: number; y: number } | null = null;
  #press: { hit: Hit; x: number; y: number; from: Draft; dragged: boolean } | null = null;

  /** `livesIn` says in which world this body would learn. */
  constructor(parts: EditorParts, livesIn: (body: Body) => Pick<World, 'limits' | 'pull'>, teach: (body: Body) => void) {
    this.#parts = parts; this.#livesIn = livesIn;
    const { grid, sheet } = parts, dots = make('g', { class: 'dots' });
    grid.setAttribute('viewBox', `${-EDGE} ${-EDGE} ${SIDE} ${SIDE}`);
    for (let i = 0; i < GRID * GRID; i++) dots.append(make('circle', { cx: i % GRID, cy: Math.floor(i / GRID), r: 0.06 }));
    this.#ink = make('g', {}); grid.append(dots, this.#ink);
    grid.addEventListener('pointerdown', (e) => this.#down(e)); grid.addEventListener('pointermove', (e) => this.#move(e)); grid.addEventListener('pointerup', (e) => this.#up(e));
    grid.addEventListener('pointercancel', () => { if (this.#press) this.#draft = this.#press.from; this.#press = this.#aim = null; this.#paint(); });
    grid.addEventListener('keydown', (e) => this.#key(e)); grid.addEventListener('focus', () => this.#paint()); grid.addEventListener('blur', () => this.#paint());
    parts.undo.addEventListener('click', () => this.#undo()); parts.remove.addEventListener('click', () => this.#remove());
    parts.clear.addEventListener('click', () => { this.#change(BLANK, 'An empty grid.'); });
    parts.close.addEventListener('click', () => sheet.close());
    parts.teach.addEventListener('click', () => {
      const body = this.#body;
      if (problemsWith(body).length) return;
      const { ok, busiest } = wobble(body);
      if (!ok) { this.#shaky = busiest; this.#say(`This body shakes itself apart. Point ${busiest + 1} shakes most, and it is marked. Move it, or join it to more points.`); this.#paint(); return; }
      sheet.close(); teach(body);
    });
    this.#paint();
  }

  get draft(): Draft { return this.#draft; }
  get #body(): Body { return { v: 1, id: 'drawn', name: 'Your creature', ...this.#draft }; }
  /** Over the whole screen on a phone, and beside the field on anything wider. */
  open(modal: boolean): void {
    if (modal) this.#parts.sheet.showModal(); else this.#parts.sheet.show();
    this.#parts.grid.focus(); this.#paint();
  }

  #say(text: string): void { this.#parts.says.textContent = text; }
  #change(next: Draft, said: string, picked: Picked = null): void {
    if (next === this.#draft) { this.#say('There is no room for that.'); return; }
    this.#before.push(this.#draft); this.#draft = next; this.#picked = picked; this.#shaky = -1; this.#say(said); this.#paint();
  }
  #undo(): void { const last = this.#before.pop(); if (!last) return; this.#draft = last; this.#picked = null; this.#shaky = -1; this.#say('Undone.'); this.#paint(); }
  #remove(): void {
    const p = this.#picked;
    if (p?.on === 'point') this.#change(removePoint(this.#draft, p.point), `Point ${p.point + 1} is gone.`);
    else if (p?.on === 'spring') this.#change(removeSpring(this.#draft, p.spring), 'The spring is gone.');
  }

  #add(x: number, y: number): void {
    const next = addPoint(this.#draft, x, y), joins = next.springs.length - this.#draft.springs.length;
    this.#change(next, `Point ${next.points.length} is placed${joins ? ` and joined to ${many(joins, 'neighbour')} by muscle` : ''}.`);
  }
  #touchPoint(point: number): void {
    const p = this.#picked;
    if (p?.on !== 'point') { this.#picked = { on: 'point', point }; this.#say(`Point ${point + 1} is picked. Tap another point to join them.`); this.#paint(); return; }
    if (p.point === point) { this.#picked = null; this.#say(`Point ${point + 1} is let go.`); this.#paint(); return; }
    const next = cycleJoin(this.#draft, p.point, point), at = springBetween(next, p.point, point);
    this.#change(next, `Points ${p.point + 1} and ${point + 1} are ${at < 0 ? 'no longer joined' : next.springs[at]![2] ? 'joined by a muscle' : 'joined by a plain spring'}.`);
  }
  #touchSpring(spring: number): void {
    const next = toggleMuscle(this.#draft, spring);
    this.#change(next, `That is now a ${next.springs[spring]![2] ? 'muscle' : 'plain spring'}.`, { on: 'spring', spring });
  }

  #place(e: PointerEvent): { x: number; y: number; reach: number } {
    const box = this.#parts.grid.getBoundingClientRect(), cell = box.width / SIDE;
    return { x: (e.clientX - box.left) / cell - EDGE, y: up((e.clientY - box.top) / cell - EDGE), reach: Math.max(TOUCH.least, Math.min(TOUCH.most, (e.pointerType === 'touch' ? TOUCH.finger : TOUCH.mouse) / cell)) };
  }
  #down(e: PointerEvent): void {
    if (e.button || this.#press) return;
    const { x, y, reach } = this.#place(e), hit = hitAt(this.#draft, x, y, reach);
    this.#parts.grid.setPointerCapture(e.pointerId);
    this.#press = { hit, x, y, from: this.#draft, dragged: false }; this.#aim = hit.on === 'cell' ? hit : null; this.#paint();
  }
  #move(e: PointerEvent): void {
    const press = this.#press;
    if (!press) return;
    const { x, y } = this.#place(e), cell = hitAt(BLANK, x, y, 0) as Hit & { on: 'cell' };
    if (press.hit.on === 'cell') this.#aim = cell;
    else if (press.hit.on === 'point' && (press.dragged || Math.hypot(x - press.x, y - press.y) > TOUCH.drag)) { press.dragged = true; this.#draft = movePoint(press.from, press.hit.point, cell.x, cell.y); this.#aim = cell; }
    this.#paint();
  }
  #up(e: PointerEvent): void {
    const press = this.#press, aim = this.#aim;
    this.#press = this.#aim = null;
    if (!press) return;
    e.preventDefault();
    if (press.hit.on === 'cell') this.#add(aim!.x, aim!.y);
    else if (press.hit.on === 'spring') this.#touchSpring(press.hit.spring);
    else if (!press.dragged) this.#touchPoint(press.hit.point);
    else { const moved = this.#draft; this.#draft = press.from; if (moved === press.from) this.#paint(); else this.#change(moved, `Point ${press.hit.point + 1} is moved.`); }
  }

  #key(e: KeyboardEvent): void {
    const step = ({ ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] } as Record<string, [number, number]>)[e.key], { x, y } = this.#cursor, p = this.#picked, here = pointAt(this.#draft, x, y);
    if (step) {
      const [nx, ny] = [Math.max(0, Math.min(GRID - 1, x + step[0])), Math.max(0, Math.min(GRID - 1, y + step[1]))];
      if (e.shiftKey && p?.on === 'point') {
        const [px, py] = this.#draft.points[p.point]!, next = movePoint(this.#draft, p.point, px + step[0], py + step[1]);
        if (next !== this.#draft) this.#cursor = { x: px + step[0], y: py + step[1] };
        this.#change(next, `Point ${p.point + 1} is at column ${this.#cursor.x + 1}, row ${this.#cursor.y + 1}.`, p);
      } else { this.#cursor = { x: nx, y: ny }; const at = pointAt(this.#draft, nx, ny); this.#say(`Column ${nx + 1}, row ${ny + 1}${at < 0 ? '' : `. Point ${at + 1}`}.`); this.#paint(); }
    } else if (e.key === 'Enter' || e.key === ' ') { if (here >= 0) this.#touchPoint(here); else this.#add(x, y); }
    else if (e.key === 'Delete' || e.key === 'Backspace') { if (!p && here >= 0) this.#picked = { on: 'point', point: here }; this.#remove(); }
    else if (e.key.toLowerCase() === 'z' && (e.ctrlKey || e.metaKey)) this.#undo();
    else return;
    e.preventDefault();
  }

  #paint(): void {
    const { grid, needs, undo, remove, teach, clear } = this.#parts, { points, springs } = this.#draft, p = this.#picked, aim = this.#aim, problems = problemsWith(this.#draft);
    this.#ink.replaceChildren();
    if (aim) this.#ink.append(make('line', { class: 'aim', x1: aim.x, x2: aim.x, y1: -EDGE, y2: GRID }), make('line', { class: 'aim', y1: up(aim.y), y2: up(aim.y), x1: -EDGE, x2: GRID }), make('circle', { class: 'aim', cx: aim.x, cy: up(aim.y), r: 0.45 }));
    springs.forEach(([a, b, m], i) => this.#ink.append(make('line', { class: `${m ? 'muscle' : 'plain'}${p?.on === 'spring' && p.spring === i ? ' picked' : ''}`, x1: points[a]![0], y1: up(points[a]![1]), x2: points[b]![0], y2: up(points[b]![1]) })));
    points.forEach(([x, y], i) => this.#ink.append(make('circle', { class: `point${p?.on === 'point' && p.point === i ? ' picked' : ''}${this.#shaky === i ? ' shaky' : ''}`, cx: x, cy: up(y), r: 0.36 })));
    if (document.activeElement === grid && grid.matches(':focus-visible')) this.#ink.append(make('rect', { class: 'cursor', x: this.#cursor.x - 0.5, y: up(this.#cursor.y) - 0.5, width: 1, height: 1 }));
    undo.disabled = !this.#before.length; remove.disabled = !p; clear.disabled = !points.length; teach.disabled = problems.length > 0;
    const odds = this.#answer(problems.length === 0), text = problems.length ? PROBLEMS[problems[0]!] : `${many(points.length, 'point')} and ${many(springs.length, 'spring')}, ${springs.filter((s) => s[2]).length} of them muscles. Ready to learn.${odds}`;
    if (needs.textContent !== text) needs.textContent = text;
  }
  /** What this body would be, worked out again with every change. Gives back how random animals did that stand as well as it does, which `drawn.ts` has taught in the world that every creature is met in. */
  #answer(ready: boolean): string {
    const { points } = this.#draft, frame = ready ? frameOf(this.#body) : null, world = this.#livesIn(this.#body), like = frame && closest(frame, world), stands = frame ? standsFor(this.#body, world.limits) : 0, up = stands >= SPEC.world.episode * SPEC.world.dt, [walk, of] = up ? ODDS.stands : ODDS.folds;
    [points.length ? String(standsOn(this.#draft).length) : '–', frame ? `${pushOf(frame, world).toFixed(1)}×` : '–', !like ? '–' : typeof like === 'string' ? `None, it is ${like}` : like.name, !frame ? '–' : up ? 'Yes' : `Folds up in ${stands.toFixed(1)} s`].forEach((text, i) => { const fact = this.#parts.facts[i]!; if (fact.textContent !== text) fact.textContent = text; });
    return frame && alike(world.limits, HOME) ? ` Of ${of} random animals that ${up ? 'stand by themselves' : 'fold up too'}, ${walk} learned to walk.` : '';
  }
}
