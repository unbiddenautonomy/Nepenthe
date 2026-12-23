/** The versioned messages between the site and an opened project. Both modes use this file. */
export type FromProject =
  | { v: 1; type: 'ready'; id: string }
  | { v: 1; type: 'signal'; id: string; name: string; value?: number | string }
  | { v: 1; type: 'score'; id: string; value: number; label?: string };
export type ToProject =
  | { v: 1; type: 'hello'; theme: 'light' | 'dark'; muted: boolean; reducedMotion: boolean }
  | { v: 1; type: 'control'; name: string; value?: number | string }
  | { v: 1; type: 'pause' }
  | { v: 1; type: 'resume' };

const str = (v: unknown): v is string => typeof v === 'string' && v.length <= 200;
const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const optional = (v: unknown) => v === undefined || str(v) || num(v);

/** Returns the message when it is one a project may send, else null. Unknown messages are ignored. */
export function readFromProject(raw: unknown, id: string, signals: readonly string[] = []): FromProject | null {
  const m = raw as Record<string, unknown> | null;
  if (!m || typeof m !== 'object' || m.v !== 1 || m.id !== id) return null;
  if (m.type === 'ready') return { v: 1, type: 'ready', id };
  if (m.type === 'signal' && str(m.name) && signals.includes(m.name) && optional(m.value)) return m as FromProject;
  if (m.type === 'score' && num(m.value) && (m.label === undefined || str(m.label))) return m as FromProject;
  return null;
}
export function readToProject(raw: unknown): ToProject | null {
  const m = raw as Record<string, unknown> | null;
  if (!m || typeof m !== 'object' || m.v !== 1) return null;
  if (m.type === 'pause' || m.type === 'resume') return { v: 1, type: m.type };
  if (m.type === 'control' && str(m.name) && optional(m.value)) return m as ToProject;
  if (m.type === 'hello' && (m.theme === 'light' || m.theme === 'dark') && typeof m.muted === 'boolean' && typeof m.reducedMotion === 'boolean') return m as ToProject;
  return null;
}

/** The site's end of the line to one frame. Only that frame, on its own origin, is heard. */
export function connect(o: {
  frame: Window; origin: string; id: string; signals?: readonly string[]; controls?: readonly string[];
  onMessage: (m: FromProject) => void; host?: Window;
}) {
  const host = o.host ?? window;
  const listen = (e: MessageEvent) => {
    if (e.source !== o.frame || e.origin !== o.origin) return;
    const m = readFromProject(e.data, o.id, o.signals);
    if (m) o.onMessage(m);
  };
  host.addEventListener('message', listen);
  return {
    send(m: ToProject) {
      if (m.type === 'control' && !(o.controls ?? []).includes(m.name)) return false;
      o.frame.postMessage(m, o.origin);
      return true;
    },
    close: () => host.removeEventListener('message', listen),
  };
}

/** A project's end, for a project that chooses to speak to the site. */
export function joinSite(o: { id: string; siteOrigin: string; onMessage: (m: ToProject) => void }) {
  window.addEventListener('message', (e) => {
    if (e.source !== window.parent || e.origin !== o.siteOrigin) return;
    const m = readToProject(e.data);
    if (m) o.onMessage(m);
  });
  const send = (m: FromProject) => window.parent.postMessage(m, o.siteOrigin);
  send({ v: 1, type: 'ready', id: o.id });
  return send;
}
