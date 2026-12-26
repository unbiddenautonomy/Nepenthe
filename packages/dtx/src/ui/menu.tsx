import { onCleanup, onMount, type JSX } from 'solid-js';

/** A small panel that hangs from a button. It goes on Escape, on a click elsewhere and when it is done, and the button has the keyboard back. */
export function Panel(p: { from: Element; label: string; class?: string; menu?: boolean; close: () => void; children: JSX.Element }): JSX.Element {
  let el!: HTMLDivElement;
  onMount(() => {
    el.showPopover();
    const at = p.from.getBoundingClientRect(), w = el.offsetWidth, h = el.offsetHeight, below = at.bottom + 4 + h <= innerHeight || at.top < h + 8;
    el.style.left = `${Math.max(6, Math.min(innerWidth - w - 6, at.left + w > innerWidth - 6 ? at.right - w : at.left))}px`;
    el.style.top = `${below ? Math.min(at.bottom + 4, innerHeight - h - 6) : at.top - h - 4}px`;
    (el.querySelector<HTMLElement>('[autofocus],button,input') ?? el).focus();
    const press = (e: PointerEvent) => { if (!el.contains(e.target as Element) && !p.from.contains(e.target as Element)) p.close(); };
    addEventListener('pointerdown', press, true);
    onCleanup(() => { removeEventListener('pointerdown', press, true); if (el.contains(document.activeElement) || document.activeElement === document.body) (p.from as HTMLElement).focus?.(); });
  });
  const step = (e: KeyboardEvent) => {
    if (e.key === 'Escape') { e.stopPropagation(); p.close(); return; }
    if (!p.menu || (e.key !== 'ArrowDown' && e.key !== 'ArrowUp')) return;
    const all = [...el.querySelectorAll<HTMLElement>('button:not(:disabled)')], at = all.indexOf(document.activeElement as HTMLElement);
    e.preventDefault();
    all[(at + (e.key === 'ArrowDown' ? 1 : -1) + all.length) % all.length]?.focus();
  };
  // It hangs over a header that can be dragged, so a press on it is its own.
  const own = (e: Event) => { e.stopPropagation(); };
  return <div ref={el} popover="manual" class={`panel ${p.class ?? ''}`} role={p.menu ? 'menu' : 'dialog'} aria-label={p.label} tabindex="-1" onKeyDown={step} onPointerDown={own} onClick={own} onDblClick={own}>{p.children}</div>;
}
