/** Finds the theme folders by themselves: a new folder with a `theme.ts` joins the switch, and nothing else changes. */
import type { Theme } from './types.ts';
const found = import.meta.glob<Theme>('./*/theme.ts', { eager: true, import: 'default' });
export const THEMES = Object.values(found).sort((a, b) => a.order - b.order);
export const DEFAULT_THEME = THEMES[0]!.id;
const pictures = import.meta.glob<string>('./*/textures/*.webp', { eager: true, query: '?url', import: 'default' });
const models = import.meta.glob<string>('./*/pieces/**/*.glb', { eager: true, query: '?url', import: 'default' });

export const theme = (id: string | null | undefined) => THEMES.find((t) => t.id === id);
export const picture = (id: string, name: string, small: boolean) => pictures[`./${id}/textures/${name}${small ? '.small' : ''}.webp`];
/** The finished model for a piece, if the theme has one. A phone gets its lighter copy when there is one. */
export const model = (id: string, name: string, small: boolean) => (small && models[`./${id}/pieces/phone/${name}.glb`]) || models[`./${id}/pieces/${name}.glb`];
