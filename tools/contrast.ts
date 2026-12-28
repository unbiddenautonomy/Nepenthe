/** Reads the colours off a page, for a check that all of its text can be read. */
import type { Page } from 'playwright-core';

/** Every colour of text on the page, with the colour behind it. A gradient counts as each of its colours. */
export const words = (page: Page) => page.evaluate(() => {
  const pen = Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d', { willReadFrequently: true })!, known = new Map<string, number[]>();
  const read = (css: string): number[] => { let c = known.get(css); if (!c) { pen.clearRect(0, 0, 1, 1); pen.fillStyle = css; pen.fillRect(0, 0, 1, 1); const [r, g, b, a] = pen.getImageData(0, 0, 1, 1).data; known.set(css, (c = [r!, g!, b!, a! / 255])); } return c; };
  const over = (top: number[], under: number[]) => [0, 1, 2].map((i) => top[i]! * top[3]! + under[i]! * (1 - top[3]!)).concat(1), hex = (c: number[]) => `#${c.slice(0, 3).map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')}`;
  const behind = (e: Element | null): number[][] => {
    if (!e) return [[255, 255, 255, 1]];
    const { backgroundColor, backgroundImage } = getComputedStyle(e), flat = read(backgroundColor), stops = (backgroundImage.match(/(?:rgba?|color|hsla?|oklab|oklch)\((?:[^()]|\([^()]*\))*\)/g) ?? []).map(read);
    if (!stops.length && flat[3] === 1) return [flat];
    const under = flat[3] === 1 ? [flat] : behind(e.parentElement).map((u) => over(flat, u));
    return stops.length ? stops.flatMap((s) => under.map((u) => over(s, u))) : under;
  };
  const pairs = new Map<string, { text: string; on: string; says: string }>(), walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT); let count = 0;
  for (let node = walk.nextNode(); node; node = walk.nextNode()) {
    const e = node.parentElement!, says = node.textContent!.trim();
    if (!says || e.closest('.unseen, script, noscript, option') || !e.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })) continue;
    count++; const style = getComputedStyle(e), colour = read(e instanceof SVGElement ? style.fill : style.color);
    for (const on of behind(e)) { const text = hex(over(colour, on)); pairs.set(text + hex(on), { text, on: hex(on), says: says.slice(0, 40) }); }
  }
  return { count, pairs: [...pairs.values()] };
});
