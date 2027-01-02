import type { Page } from 'playwright-core';

/** Anything that reaches past the edge, is cut short or that a thumb could miss, and any name without its mark. A control's reach counts what its ::after adds. */
export const faults = (page: Page) => page.evaluate(() => {
  const out: string[] = [], name = (e: Element) => `${e.className || e.tagName} “${(e.getAttribute('aria-label') ?? e.textContent ?? '').slice(0, 24)}”`;
  if (document.documentElement.scrollWidth > innerWidth || document.documentElement.scrollHeight > innerHeight) out.push(`the page is ${document.documentElement.scrollWidth} by ${document.documentElement.scrollHeight}`);
  for (const e of document.querySelectorAll('.phone *')) {
    if (e.closest('svg,.canvas,[hidden]')) continue;
    const box = e.getBoundingClientRect();
    if (box.width && (box.right > innerWidth + 1 || box.left < -1)) out.push(`${name(e)} reaches ${Math.round(box.left)} to ${Math.round(box.right)}`);
    if (e.matches('button,[role=slider]') && box.width && !e.matches(':disabled')) {
      const after = getComputedStyle(e, '::after'), grown = (...sides: ('top' | 'bottom' | 'left' | 'right')[]) => (after.position === 'absolute' ? sides.reduce((a, s) => a - Math.min(0, parseFloat(after[s]) || 0), 0) : 0), high = box.height + grown('top', 'bottom'), wide = box.width + grown('left', 'right');
      if (high < 43.5 || wide < 43.5) out.push(`${name(e)} is ${Math.round(wide)} by ${Math.round(high)}`);
    }
    if (e.matches('.name') && !e.textContent!.endsWith('™')) out.push(`${name(e)} has no mark`);
    if (!e.children.length && e.textContent && box.width && e.scrollWidth > e.clientWidth + 1 && e.clientWidth && getComputedStyle(e).textOverflow !== 'ellipsis' && getComputedStyle(e).display !== 'inline') out.push(`${name(e)} is cut`);
  }
  return out;
});
