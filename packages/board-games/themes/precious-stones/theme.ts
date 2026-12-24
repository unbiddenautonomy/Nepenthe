import type { Stone, Theme } from '../types.ts';

const GOLD = { colour: '#cfa35a', rough: 0.26, metal: 1 };
/** Polished, not cut: a soft gleam on the surface, and a little light soaking into the thin parts. */
const stones: Stone[] = [
  { id: 'onyx', name: 'Black onyx', dark: { map: 'onyx', rough: 0.24, polish: 0.55, scale: 1.7 }, flat: ['#3a393f', '#0d0d10', '#e8dcc6'], sheet: 'onyx' },
  { id: 'ruby', name: 'Ruby', dark: { map: 'ruby', rough: 0.3, polish: 0.45, scale: 1.6, soak: { colour: '#ff1e3c', deep: 0.2 } }, flat: ['#b01630', '#4a0310', '#f7dcd0'], sheet: 'ruby' },
  { id: 'emerald', name: 'Emerald', dark: { map: 'emerald', rough: 0.3, polish: 0.45, scale: 1.6, soak: { colour: '#19c987', deep: 0.13 } }, flat: ['#0f7d57', '#02301f', '#d6f0e2'], sheet: 'emerald' },
  { id: 'amethyst', name: 'Amethyst', dark: { map: 'amethyst', colour: '#d6d0e0', rough: 0.3, polish: 0.45, scale: 1.7, soak: { colour: '#9a55ff', deep: 0.14 } }, flat: ['#6a3bb0', '#22103f', '#e9dcf8'], sheet: 'amethyst' },
  { id: 'tiger', name: "Tiger's eye", dark: { map: 'tiger', rough: 0.3, polish: 0.5, scale: 1.5, colour: '#84776c', sheen: { colour: '#e39a2e', tight: 26, power: 0.22 } }, flat: ['#8f5418', '#2f1606', '#f6e3bd'], sheet: 'tiger' },
];
export default {
  id: 'precious-stones', name: 'Precious stones', order: 3, about: 'Polished stones on ivory and agate, bound in gold',
  page: {
    ground: '#262224', ground2: '#100e0f', ink: '#f4eee4', soft: '#b9aea2', hair: 'rgb(244 238 228 / .2)', mark: '#27b8b0', alarm: '#ff5a5f', good: '#7fdcc4',
    key: '#d9b36a', onKey: '#1a1208', flare: 100, weight: 360, dark: true,
  },
  flat: {
    squareLight: 'ivory', squareDark: 'agate', pointA: '#7d6a58', pointB: '#d9cbb0', bed: 'agate', frame: '#17151a', line: '#cfa35a',
    light: ['#fbfbf9', '#ccd3da', '#23232a'], dark: stones[0]!.flat,
    dice: '#efeae2', pips: '#1b1417', lightSheet: 'moonstone', darkSheet: 'onyx',
  },
  solid: {
    light: { map: 'moonstone', rough: 0.24, polish: 0.6, scale: 1.6, soak: { colour: '#a9c8ff', deep: 0.09 }, sheen: { colour: '#6fa2ff', tight: 7, power: 0.32 } },
    dark: stones[0]!.dark,
    squareLight: { map: 'ivory', rough: 0.34, polish: 0.25, scale: 3.4 },
    squareDark: { map: 'agate', rough: 0.34, polish: 0.25, scale: 3.4 },
    frame: { map: 'onyx', rough: 0.3, polish: 0.4, scale: 5 },
    line: GOLD,
    pointA: { map: 'ivory', colour: '#8d7a68', rough: 0.4, scale: 5 },
    pointB: { map: 'ivory', rough: 0.4, scale: 5 },
    bed: { map: 'agate', colour: '#8d888e', rough: 0.45, scale: 7 },
    dice: { map: 'pearl', rough: 0.25, polish: 0.5, scale: 2 },
    pips: { colour: '#1b1417', rough: 0.4 },
    crown: { colour: '#e0b55e', rough: 0.22, metal: 1 },
  },
  band: GOLD, grid: true, stones,
  frame: 'block',
  cup: GOLD,
  light: {
    sky: '#3a3432', room: 1, key: '#fff3e2', keyPower: 2.8, keyFrom: [-6, 12, -3], fill: 0.25, exposure: 1.02,
    windows: [
      { at: [-9, 8, -4], size: [5, 6], power: 9, colour: '#fff1de' }, { at: [9, 6, 2], size: [3, 6], power: 3, colour: '#dfe8ff' },
      { at: [0, 12, 2], size: [7, 3], power: 4, colour: '#ffffff' }, { at: [2, 5, 10], size: [9, 3], power: 2.4, colour: '#ffe9d0' }, { at: [0, 3, -12], size: [16, 3], power: 3, colour: '#f2efff' },
    ],
  },
  sound: { pitch: 2050, ring: 0.09, click: 0.6, partials: [1, 2.76, 5.4], wave: 'sine' },
} satisfies Theme as Theme;
