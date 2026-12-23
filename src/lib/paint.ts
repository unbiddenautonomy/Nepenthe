/** WCAG contrast, and the choice of text colour for a wall. */
export type Chart = { structure: Record<'plaster' | 'ink' | 'brass', string>; colours: Record<string, string> };
export type Pair = { wall: string; accent: string; onWall: string; onAccent: string; dark: boolean };

const channel = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
export function luminance(hex: string): number {
  if (!/^#[0-9a-f]{6}$/i.test(hex)) throw new Error(`"${hex}" is not a six-digit colour`);
  const [r, g, b] = [1, 3, 5].map((i) => channel(parseInt(hex.slice(i, i + 2), 16) / 255));
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
}
export function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}
export const MIN_TEXT = 4.5;

/** Resolves a named pair, choosing ink or plaster for the text on each. Throws when neither passes. */
export function resolvePair(chart: Chart, names: [string, string], who = 'pair'): Pair {
  const { ink, plaster } = chart.structure;
  const pick = (name: string) => {
    const hex = chart.colours[name];
    if (!hex) throw new Error(`${who}: "${name}" is not on the paint chart`);
    const text = contrast(hex, ink) >= contrast(hex, plaster) ? ink : plaster;
    const ratio = contrast(hex, text);
    if (ratio < MIN_TEXT) throw new Error(`${who}: text on ${name} (${hex}) reaches ${ratio.toFixed(2)}:1, below ${MIN_TEXT}:1`);
    return { hex, text };
  };
  const wall = pick(names[0]);
  const accent = pick(names[1]);
  return { wall: wall.hex, accent: accent.hex, onWall: wall.text, onAccent: accent.text, dark: wall.text === plaster };
}
