/** The filter and search on the work page. */
import { all, one } from './env.ts';
const form = one<HTMLFormElement>('[data-filter]');
if (form) {
  const themes = all<HTMLButtonElement>('[data-theme-to]', form), items = all('[data-item]'), groups = all('[data-group]');
  let theme = '';
  const run = () => {
    const words = String(new FormData(form).get('q')).toLowerCase().split(/\s+/).filter(Boolean);
    for (const g of groups) {
      const list = all('[data-item]', g);
      for (const i of list) i.hidden = !words.every((w) => i.dataset.text!.includes(w));
      g.hidden = (theme !== '' && g.id !== theme) || list.every((i) => i.hidden);
    }
    const n = items.filter((i) => !i.hidden && !i.closest<HTMLElement>('[data-group]')!.hidden).length;
    one('[role=status]', form)!.textContent = `${n || 'No'} ${n === 1 ? form.dataset.one : form.dataset.many}`;
    one('[data-none]')!.hidden = n > 0;
  };
  form.addEventListener('input', run);
  form.addEventListener('submit', (e) => e.preventDefault());
  form.addEventListener('click', (e) => {
    const b = (e.target as Element).closest<HTMLButtonElement>('[data-theme-to]');
    if (!b) return;
    theme = b.dataset.themeTo!;
    for (const t of themes) t.setAttribute('aria-pressed', String(t === b));
    run();
  });
}
