import { Show, type JSX } from 'solid-js';

/** Every part of the desk is one of these. The pane that has the keyboard is the one whose light is on. */
export function Pane(p: { title: string; class?: string; lit?: boolean; link?: 1 | 2 | 3 | 4; about?: JSX.Element; tools?: JSX.Element; children: JSX.Element }): JSX.Element {
  return (
    <section class={`pane ${p.class ?? ''}`} data-lit={p.lit ? '' : undefined} aria-label={p.title}>
      <header>
        <i class="light" aria-hidden="true" />
        <h2>{p.title}</h2>
        <div class="about">{p.about}</div>
        {p.tools}
        <Show when={p.link}><button class="link" data-group={p.link} title={`Link group ${p.link}. Panes with this dot follow one name`} aria-label={`Link group ${p.link}`} /></Show>
      </header>
      <div class="inside">{p.children}</div>
    </section>
  );
}

/** One choice out of a few, drawn as a row of keys. Its keys say that they are buttons, because inside a form any other kind would send it. */
export function Choice<T extends string>(p: { label: string; of: readonly T[]; at: T; pick?: (t: T) => void; class?: string }): JSX.Element {
  return (
    <div class={`choice ${p.class ?? ''}`} role="radiogroup" aria-label={p.label}>
      {p.of.map((o) => <button type="button" role="radio" aria-checked={p.at === o} onClick={() => p.pick?.(o)}>{o}</button>)}
    </div>
  );
}
