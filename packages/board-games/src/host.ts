/** Speaks to the page around this one, through the site's own message file. Alone in a tab it does nothing. */
import { joinSite, type ToProject } from '../../../src/lib/messages.ts';
export function joinHost(hear: (m: ToProject) => void): (name: string, value?: number | string) => void {
  if (window.parent === window) return () => {};
  const id = 'board-games', send = joinSite({ id, siteOrigin: location.origin, onMessage: hear });
  return (name, value) => send({ v: 1, type: 'signal', id, name, ...(value === undefined ? {} : { value }) });
}
