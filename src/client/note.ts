/** The contact forms: sent without leaving the page, with the answer written under the button. */
import { say as put } from '../lib/fill.ts';
document.addEventListener('submit', async (e) => {
  const form = e.target as HTMLFormElement;
  if (!form.matches('[data-note]')) return;
  e.preventDefault();
  const say = form.querySelector<HTMLElement>('[role=status]')!, button = form.querySelector('button')!;
  (form.elements.namedItem('open_ms') as HTMLInputElement).value = String(Math.round(performance.now()));
  const fields = Object.fromEntries(new FormData(form)) as Record<string, string>;
  button.disabled = true;
  say.textContent = 'Sending.';
  try {
    const r = await fetch(form.action, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(fields) });
    const body = (await r.json()) as { ok?: boolean; error?: string };
    if (!body.ok) throw new Error(body.error);
    form.reset();
    document.dispatchEvent(new CustomEvent('note-sent')); // the robot arm posts it
    say.textContent = put(form.dataset.sent!, { visitor: fields.name!.trim(), email: fields.email! });
  } catch (err) {
    say.textContent = (err instanceof Error && !(err instanceof TypeError) && !(err instanceof SyntaxError) && err.message) || 'That did not send. Check your connection and try again.';
  }
  button.disabled = false;
});
