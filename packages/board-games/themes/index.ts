/** Finds the theme folders by themselves: a new folder with a `theme.ts` joins the switch, and nothing else changes. */
import type { Theme } from './types.ts';
const found = import.meta.glob<Theme>('./*/theme.ts', { eager: true, import: 'default' });
export const THEMES = Object.values(found).sort((a, b) => a.order - b.order);
export const DEFAULT_THEME = THEMES[0]!.id;
const pictures = import.meta.glob<string>('./*/textures/*.webp', { eager: true, query: '?url', import: 'default' });
const models = import.meta.glob<string>('./*/pieces/**/*.glb', { eager: true, query: '?url', import: 'default' });

const sheets = import.meta.glob<string>('./*/flat/*.webp', { eager: true, query: '?url', import: 'default' });

export const theme = (id: string | null | undefined) => THEMES.find((t) => t.id === id);
/** The theme with another of its stones on the dark side. */
export function wearing(t: Theme, stone: string | null | undefined): Theme {
  const s = t.stones?.find((x) => x.id === stone) ?? t.stones?.[0];
  return s ? { ...t, stone: s.id, strip: s.dark, solid: { ...t.solid, dark: s.dark }, flat: { ...t.flat, dark: s.flat, darkSheet: s.sheet } } : t;
}
export const picture = (id: string, name: string, small: boolean) => pictures[`./${id}/textures/${name}${small ? '.small' : ''}.webp`];
export const sheet = (id: string, name: string, small: boolean) => sheets[`./${id}/flat/${name}${small ? '.small' : ''}.webp`];
/** The model for a piece: the theme's own, or the house set's. A phone gets the lighter copy when there is one. */
export const model = (id: string, name: string, small: boolean) => [id, 'house-set'].map((at) => (small && models[`./${at}/pieces/phone/${name}.glb`]) || models[`./${at}/pieces/${name}.glb`]).find(Boolean);
