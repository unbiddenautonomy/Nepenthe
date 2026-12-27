/** The exploit gallery. Each creature runs on the twin with its fault put back, beside the same brain under the room's own rules. */
import { racersOf, type Exploit } from '../exploits/types.ts';
import buzz from '../exploits/buzz.json';
import hover from '../exploits/hover.json';
import speck from '../exploits/speck.json';
import { frameOf } from '../core/body.ts';
import { floorHeight, groundOf } from '../core/ground.ts';
import { Race } from '../core/race.ts';
import { SPEC } from '../core/spec.ts';
import { num } from '../board/rows.ts';
import { Pace } from '../gpu/scheduler.ts';
import { html } from './make.ts';
import { drawRacers } from './plain-field.ts';
import { SIZE, type RoomInk, type Still } from './look.ts';

// A JSON file cannot say that a list of two numbers is a pair.
const EXPLOITS = [buzz, hover, speck] as unknown as readonly Exploit[];
const { episode } = SPEC.world, flat = groundOf({ kind: 'flat' });

export function gallery(ink: () => RoomInk, still: Still, resting: () => boolean): HTMLElement {
  return html('ul', { class: 'gallery' }, ...EXPLOITS.map((exploit) => {
    const { title, does, found, fix, then, now, body, allowed, aloft } = exploit, canvas = html('canvas', { role: 'img', 'aria-label': `${title} on a flat floor` }), button = html('button', { type: 'button', class: 'btn' }, 'Watch it cheat'), wide = SIZE.exploit * Math.max(frameOf(body, allowed).length, SIZE.exploitLeast);
    let race = new Race(racersOf(exploit), flat, episode), pace = new Pace(), frame = 0;
    const draw = () => {
      const sharp = Math.min(2, devicePixelRatio), width = Math.round(canvas.clientWidth * sharp), height = Math.round(canvas.clientHeight * sharp); if (canvas.width !== width || canvas.height !== height) { canvas.width = width; canvas.height = height; }
      const at = race.distances().map((d, i) => d * SPEC.floor.cell + race.lanes[i]!.frame.startX), x = (Math.max(...at) + Math.min(...at)) / 2, across = Math.max(wide, (Math.max(...at) - Math.min(...at)) * 1.6);
      drawRacers(canvas, flat, race.lanes, now === null ? ['Fault put back'] : ['Fault put back', 'Mended'], { x, y: floorHeight(flat, x) + (0.5 - SIZE.floorAt) * across * (height / width), wide: across }, ink(), sharp);
    };
    const tick = (time: number) => { if (!canvas.isConnected) return; if (resting()) pace.rest(); const steps = pace.due(time, episode - race.at); if (steps) race.step(steps); if (!still.matches || race.over) draw(); if (race.over) button.textContent = 'Watch it again'; else frame = requestAnimationFrame(tick); };
    button.addEventListener('click', () => { cancelAnimationFrame(frame); race = new Race(racersOf(exploit), flat, episode); pace = new Pace(); frame = requestAnimationFrame(tick); });
    new ResizeObserver(draw).observe(canvas);
    return html('li', { id: `exploit-${exploit.id}` }, html('h4', {}, title), canvas, button,
      html('p', {}, `${does} It scored ${num(then)} body lengths, with no point on the ground for ${Math.round(100 * aloft)}% of the time.`), html('p', {}, `${fix} ${now === null ? '' : `The same brain now goes ${num(now)}.`}`), html('p', { class: 'soft' }, found));
  }));
}
