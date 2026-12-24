import type { Theme } from '../types.ts';

export default {
  id: 'marble', name: 'Marble', order: 1, about: 'White and black marble in daylight',
  page: {
    ground: '#d3d9dc', ground2: '#b9c2c7', ink: '#141b20', soft: '#46535b', hair: 'rgb(20 27 32 / .22)', mark: '#1f7fc0', alarm: '#c2202c', good: '#1b6b4c',
    key: '#141b20', onKey: '#f3f5f5', flare: 100, weight: 420, dark: false,
  },
  flat: {
    squareLight: 'pale', squareDark: 'blue', pointA: '#8d989e', pointB: '#3f6358', bed: 'pale', frame: '#eef0f0', line: '#8b969c',
    light: ['#ffffff', '#cfd6da', '#2a343a', '#5a6770'], dark: ['#434b51', '#0d1012', '#f1f4f5', '#c7d0d5'],
    dice: '#fbfcfc', pips: '#15191c', crown: '#7d8b94',
  },
  solid: {
    light: { map: 'white', rough: 0.16, polish: 0.9, scale: 1.5 },
    dark: { map: 'black', rough: 0.14, polish: 0.9, scale: 2.1 },
    lightTrim: { colour: '#37434a', rough: 0.3, metal: 0.9 },
    darkTrim: { colour: '#dfe6ea', rough: 0.2, metal: 1 },
    squareLight: { map: 'pale', colour: '#e2e6e8', rough: 0.42, scale: 5 },
    squareDark: { map: 'blue', rough: 0.42, scale: 5 },
    frame: { map: 'white', rough: 0.2, polish: 0.6, scale: 7 },
    line: { colour: '#aab4ba', rough: 0.25, metal: 1 },
    pointA: { map: 'pale', colour: '#8f9a9f', rough: 0.35, scale: 6 },
    pointB: { map: 'green', rough: 0.35, scale: 6 },
    bed: { map: 'pale', rough: 0.45, scale: 7 },
    dice: { map: 'white', rough: 0.2, polish: 0.8, scale: 3 },
    pips: { colour: '#14181b', rough: 0.5 },
    crown: { colour: '#c9d2d7', rough: 0.18, metal: 1 },
    jewel: { colour: '#c9d2d7', rough: 0.18, metal: 1 },
    table: { colour: '#cfd6da', rough: 0.95 },
  },
  frame: 'block',
  light: {
    sky: '#8d9aa3', room: 0.5, key: '#fffaf2', keyPower: 2.3, keyFrom: [-6, 13, -4], fill: 0.35, exposure: 0.92,
    windows: [
      { at: [-9, 7, -5], size: [5, 7], power: 9, colour: '#f3f8ff' }, { at: [-9, 7, 3], size: [5, 7], power: 7, colour: '#f3f8ff' },
      { at: [9, 5, -2], size: [3, 6], power: 1.6, colour: '#fff3e2' }, { at: [0, 12, 0], size: [7, 3], power: 3, colour: '#ffffff' },
    ],
  },
  sound: { pitch: 1450, ring: 0.055, click: 0.9, partials: [1, 2.31, 3.94], wave: 'sine' },
} satisfies Theme as Theme;
