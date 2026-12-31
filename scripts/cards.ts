/**
 * The pictures a shared link shows, 1200 by 630: one for the site and one for each project. They are drawn in the
 * approved day look from the same words, project files and colours as the pages, so nothing here is kept by hand.
 */
import { mkdirSync, readFileSync } from 'node:fs';
import * as fontkit from 'fontkit';
import sharp, { type OverlayOptions } from 'sharp';
import { drawing } from '../src/lib/icons.ts';
import type { Project, SiteData } from '../src/lib/load.ts';
import { MARKED } from '../src/lib/words.ts';

const W = 1200, H = 630;
/** How far the eye sits above the line the letters stand on, in ems. */
const EYE = 0.63;
const load = (file: string, wght: number) => (fontkit.create(readFileSync(`public/fonts/${file}.woff2`)) as fontkit.Font).getVariation({ wght });
const mix = (hex: string, part: number, other = '#ffffff') => `#${[1, 3, 5].map((i) => Math.round(parseInt(hex.slice(i, i + 2), 16) * part + parseInt(other.slice(i, i + 2), 16) * (1 - part)).toString(16).padStart(2, '0')).join('')}`;

/** Letters as shapes, so the picture is the same on a machine without the fonts. `space` is the letter spacing in ems. */
type Ink = [text: string, colour: string];
function write(font: fontkit.Font, size: number, space = 0) {
  const k = size / font.unitsPerEm;
  const run = (text: string) => font.layout(text);
  const width = (text: string) => run(text).positions.reduce((n, p) => n + p.xAdvance * k + space * size, -space * size);
  const put = (parts: Ink[], x: number, y: number) => {
    const { glyphs, positions } = run(parts.map(([t]) => t).join(''));
    const inks = parts.flatMap(([t, c]) => [...t].map(() => c));
    let at = x, letter = 0, out = '';
    glyphs.forEach((g, i) => {
      const d = g.path.toSVG();
      if (d) out += `<path fill="${inks[letter]}" transform="translate(${at.toFixed(2)} ${y}) scale(${k} ${-k})" d="${d}"/>`;
      letter += g.codePoints.length;
      at += positions[i]!.xAdvance * k + space * size;
    });
    return out;
  };
  /** Breaks a line at spaces. The last line that fits ends in an ellipsis when there is more. */
  const wrap = (text: string, room: number, most: number) => {
    const lines: string[] = [''];
    for (const word of text.split(' ')) {
      const next = `${lines.at(-1)} ${word}`.trim();
      if (width(next) <= room || !lines.at(-1)) lines[lines.length - 1] = next;
      else lines.push(word);
    }
    if (lines.length > most) { lines.length = most; lines[most - 1] = `${lines[most - 1]!.replace(/[,.;: ]+$/, '')}…`; }
    return lines;
  };
  return { width, put, wrap };
}

export async function drawCards(d: SiteData, posterOf: (p: Project) => string) {
  const { words } = d, { name, accent_letters: letters, hero, settings } = words;
  const [, bright, deep] = readFileSync('src/styles/tokens.css', 'utf8').match(new RegExp(`\\[data-accent="${settings.accent}"\\]\\{--acc-base:(#\\w{6});--acc-day:(#\\w{6})`)) as unknown as [string, string, string];
  const fg = '#0e1a2b', soft = '#44536a', edge = '#c6d0dc', panel = '#f4f7fa';
  const sans = load('inter', 650), text = load('inter', 450), mono = load('jetbrains-mono', 500);
  const at = letters ? name.indexOf(letters) : 0;
  /** The name in its own letters, with the eye in the head of the I. */
  const mark = (size: number) => {
    const own = name === MARKED, pen = own ? write(fontkit.create(readFileSync('fonts/mark.woff2')) as fontkit.Font, size) : write(sans, size, -0.04), e = size * 0.0933;
    return { width: pen.width(name), put: (x: number, y: number) => {
      const letters = pen.put(brand, x, y);
      if (!own) return letters;
      const cx = x + pen.width(name.slice(0, 3)) + size * 0.0467 + e, cy = y - size * EYE;
      return `${letters}<circle cx="${cx}" cy="${cy}" r="${e * 0.775}" fill="#fff"/><circle cx="${cx}" cy="${cy}" r="${e * 0.558}" fill="${bright}"/><circle cx="${cx}" cy="${cy}" r="${e * 0.29}" fill="#0b1c3d"/><circle cx="${cx + e * 0.217}" cy="${cy - e * 0.242}" r="${e * 0.15}" fill="#fff"/>`;
    } };
  };
  const brand: Ink[] = letters ? [[name.slice(0, at), fg], [letters, deep], [name.slice(at + letters.length), fg]] : [[name, deep]];

  const defs = `<style>.a{fill:${deep}}.b{fill:${bright}}.c{fill:${mix(bright, 0.34)}}.k{fill:#12294a}.w{fill:#fff}</style><defs>
    <filter id="glow" x="-150%" y="-60%" width="400%" height="220%"><feGaussianBlur stdDeviation="26"/></filter>
    <filter id="soft" x="-100%" y="-100%" width="300%" height="300%"><feGaussianBlur stdDeviation="4"/></filter>
    <filter id="shade" x="-20%" y="-20%" width="140%" height="150%"><feGaussianBlur stdDeviation="18"/></filter>
    <radialGradient id="lamp" cx=".5" cy=".42" r=".75"><stop offset=".2" stop-color="#fff"/><stop offset=".6" stop-color="${mix(bright, 0.12)}"/><stop offset="1" stop-color="${mix(bright, 0.42)}"/></radialGradient>
    <linearGradient id="glass" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff"/><stop offset=".55" stop-color="${mix(bright, 0.14)}"/><stop offset="1" stop-color="${mix(bright, 0.26)}"/></linearGradient>
    <linearGradient id="flap" x1="1" y1="0" x2="0" y2="1"><stop offset=".3" stop-color="#f2f6fb"/><stop offset=".8" stop-color="${mix(bright, 0.42, '#b4c3d9')}"/></linearGradient>
    <radialGradient id="a" cx=".25" cy=".2" r=".75"><stop offset="0" stop-color="${bright}"/><stop offset="1" stop-color="${bright}" stop-opacity="0"/></radialGradient>
    <radialGradient id="b" cx=".85" cy=".95" r=".75"><stop offset="0" stop-color="${mix(bright, 0.45)}"/><stop offset="1" stop-color="${mix(bright, 0.45)}" stop-opacity="0"/></radialGradient>
  </defs>`;
  const plate = (x: number, y: number, w: number, h: number, r = 26, fill = panel) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="${fill}" stroke="${edge}"/><rect x="${x + 2}" y="${y + 2}" width="${w - 4}" height="${h - 4}" rx="${r - 2}" fill="none" stroke="#fff" stroke-width="2"/>`;
  const lamp = (x: number, y: number, w: number, h: number) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="18" fill="${bright}" opacity=".5" filter="url(#glow)"/><rect x="${x - 9}" y="${y - 9}" width="${w + 18}" height="${h + 18}" rx="25" fill="${panel}" stroke="${edge}"/><rect x="${x}" y="${y}" width="${w}" height="${h}" rx="17" fill="url(#lamp)" stroke="${mix(bright, 0.6)}"/>`;
  const lens = (x: number, y: number) => `<circle cx="${x}" cy="${y}" r="23" fill="${panel}" stroke="${mix(bright, 0.4, '#a3b3c8')}"/><circle cx="${x}" cy="${y}" r="15" fill="#fff" stroke="${edge}"/><circle cx="${x}" cy="${y}" r="7" fill="none" stroke="${mix(bright, 0.7)}" stroke-width="2.5"/>`;
  const dot = (x: number, y: number) => `<circle cx="${x}" cy="${y}" r="9" fill="${bright}" opacity=".35" filter="url(#soft)"/><circle cx="${x}" cy="${y}" r="4" fill="${bright}"/>`;
  const vent = (x: number, y: number) => [0, 12, 24].map((k) => `<rect x="${x}" y="${y + k}" width="46" height="4" rx="2" fill="${edge}"/>`).join('');
  const tile = (p: Project, x: number, y: number) => `<rect x="${x}" y="${y}" width="64" height="64" rx="17" fill="#fff" stroke="${edge}"/><svg x="${x + 3}" y="${y + 3}" width="58" height="58" viewBox="0 0 64 64">${drawing(p.id, p.title)}</svg>`;
  const lines = (list: string[], pen: ReturnType<typeof write>, x: number, y: number, step: number, colour: string) => list.map((l, i) => pen.put([[l, colour]], x, y + i * step)).join('');
  const save = (id: string, inner: string, over: OverlayOptions[] = [], top = '') =>
    sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">${defs}<rect width="${W}" height="${H}" fill="#cfd8e4"/>${inner}</svg>`))
      .composite([...over, ...(top ? [{ input: Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">${defs}${top}</svg>`) }] : [])])
      .jpeg({ quality: 86, mozjpeg: true }).toFile(`public/media/cards/${id}.jpg`);

  mkdirSync('public/media/cards', { recursive: true });

  const label = write(mono, 19, 0.2);
  const home = () => {
    const size = Math.min(152, 700 / mark(1).width), big = mark(size), say = write(text, 33, -0.012);
    const kicker = hero.kicker.toUpperCase(), line: Ink[] = [[`${hero.lead} `, soft], [hero.types[0]!, deep]], said = line.map(([t]) => t).join('');
    const mid = (w: number) => (W - w) / 2;
    return save('home', `
      ${plate(-30, -30, 178, 330)}${plate(-30, 303, 178, 360)}${plate(1052, -30, 178, 390)}${plate(1052, 363, 178, 300)}
      ${plate(151, -30, 898, 540, 30)}
      ${lamp(44, 58, 62, 176)}${lamp(1094, 74, 62, 220)}${lens(75, 366)}${dot(75, 414)}${vent(75, 566)}${lens(1125, 426)}${dot(1125, 474)}${vent(1078, 566)}
      ${plate(151, 516, 898, 96, 24, 'url(#glass)')}<rect x="163" y="589" width="874" height="9" rx="4.5" fill="#b4c3d6"/>
      ${d.slider.slice(0, 9).map((p, i) => tile(p, 176 + i * 96, 524)).join('')}
      ${label.put([[kicker, deep]], mid(label.width(kicker)), 146)}
      ${big.put(mid(big.width), 246 + size * 0.36)}
      ${say.put(line, mid(say.width(said)), 398)}`);
  };

  const [x, y, w, h, cut] = [69, 110, 656, 410, 74];
  const one = async (p: Project) => {
    const head = write(sans, 54, -0.035), body = write(text, 25, -0.008), sign = mark(32), room = 352, left = 780;
    const title = head.wrap(p.title, room, 3), plain = body.wrap(p.plain ?? p.about ?? '', room, 4), section = label.wrap(p.sectionName.toUpperCase(), room, 1);
    const shape = `M${x + 16} ${y}H${x + w - cut}L${x + w} ${y + cut}V${y + h - 16}Q${x + w} ${y + h} ${x + w - 16} ${y + h}H${x + 16}Q${x} ${y + h} ${x} ${y + h - 16}V${y + 16}Q${x} ${y} ${x + 16} ${y}Z`;
    const picture = p.blank
      ? Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}">${defs}<rect width="${w}" height="${h}" fill="${mix(deep, 0.86, '#0a1f44')}"/><rect width="${w}" height="${h}" fill="url(#a)"/><rect width="${w}" height="${h}" fill="url(#b)"/>${[34, 62, 98, 144, 202, 276, 370].map((r, i) => `<circle cx="${w / 2}" cy="${h / 2}" r="${r}" fill="none" stroke="#fff" stroke-width="${2 + i * 0.9}" opacity="${0.95 - i * 0.12}"/>`).join('')}</svg>`)
      : await sharp(posterOf(p)).resize({ width: w, height: h, fit: 'cover' }).toBuffer();
    const mask = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><path transform="translate(${-x} ${-y})" d="${shape}"/></svg>`);
    const cover = await sharp(picture).ensureAlpha().composite([{ input: mask, blend: 'dest-in' }]).png().toBuffer();
    const top = 150 + 54 * 0.72;
    return save(p.id, `
      ${plate(20, 20, W - 40, H - 40, 32)}
      <rect x="470" y="22" width="260" height="6" rx="3" fill="${bright}" opacity=".7" filter="url(#glow)"/><rect x="470" y="21" width="260" height="6" rx="3" fill="${mix(bright, 0.4)}"/>
      <rect x="${x}" y="${y + 26}" width="${w}" height="${h}" rx="30" fill="#28467a" opacity=".3" filter="url(#shade)"/>
      <path d="${shape}" fill="#fff" stroke="#fff" stroke-width="18" stroke-linejoin="round"/>
      ${label.put([[section[0]!, deep]], left, 124)}
      ${lines(title, head, left, top, 58, fg)}
      ${lines(plain, body, left, top + (title.length - 1) * 58 + 50, 35, soft)}
      ${sign.put(left, y + h + 2)}`,
      [{ input: cover, left: x, top: y }],
      `<path d="M${x + w - cut} ${y - 9}L${x + w + 9} ${y + cut}L${x + w - cut * 0.78} ${y + cut * 0.9}Z" fill="url(#flap)"/><path d="M${x + w - cut} ${y - 9}L${x + w + 9} ${y + cut}" stroke="${bright}" stroke-width="2.5"/>`);
  };
  await Promise.all([home(), ...d.paged.map(one)]);
}
