import type { Theme } from '../types.ts';

export default {
  id: 'wooden', name: 'Wooden', order: 2, about: 'Boxwood and ebony under a warm lamp',
  page: {
    ground: '#1d4636', ground2: '#0d261c', ink: '#f6ecd6', soft: '#c0ceb9', hair: 'rgb(246 236 214 / .24)', mark: '#e8b450', alarm: '#ff7a66', good: '#b5e08a',
    key: '#f0c469', onKey: '#22160a', flare: 0, weight: 480, dark: true,
  },
  flat: {
    squareLight: 'maple', squareDark: 'walnut', pointA: '#8d4a2a', pointB: '#ecd3a2', bed: 'walnut', frame: '#4c2f1c', line: '#c89a4a',
    light: ['#f8e6b8', '#d2ae6c', '#3a2413', '#7a4a22'], dark: ['#4a3a33', '#130d0b', '#f5e3bd', '#c89a4a'],
    dice: '#f0d9a4', pips: '#2a1a10', crown: '#d6a545',
  },
  solid: {
    light: { map: 'box', rough: 0.38, polish: 0.25, scale: 2.2 },
    dark: { map: 'ebony', rough: 0.34, polish: 0.3, scale: 2.2 },
    lightTrim: { colour: '#4a2c17', rough: 0.45 },
    darkTrim: { colour: '#d9ab52', rough: 0.28, metal: 1 },
    squareLight: { map: 'maple', rough: 0.45, scale: 4 },
    squareDark: { map: 'walnut', rough: 0.45, scale: 4 },
    frame: { map: 'walnut', colour: '#b8a89c', rough: 0.36, polish: 0.35, scale: 5 },
    line: { colour: '#d9ab52', rough: 0.3, metal: 1 },
    pointA: { map: 'cherry', rough: 0.42, scale: 4 },
    pointB: { map: 'maple', rough: 0.42, scale: 4 },
    bed: { map: 'walnut', rough: 0.5, scale: 6 },
    dice: { map: 'box', rough: 0.4, polish: 0.3, scale: 3 },
    pips: { colour: '#21140b', rough: 0.6 },
    crown: { colour: '#e0b257', rough: 0.24, metal: 1 },
    jewel: { colour: '#e0b257', rough: 0.24, metal: 1 },
    table: { colour: '#1f5340', rough: 1 },
  },
  frame: 'mitred',
  cup: { colour: '#5a2f1a', rough: 0.62 },
  light: {
    sky: '#4a3a2a', room: 0.8, key: '#ffe4bf', keyPower: 4, keyFrom: [6.5, 10, -3], fill: 0.42, exposure: 1.08, pool: 0.75,
    windows: [{ at: [7, 8, -4], size: [3, 3], power: 26, colour: '#ffcf8f' }, { at: [-9, 5, 4], size: [5, 5], power: 1.6, colour: '#8fb0c8' }, { at: [0, 11, 5], size: [6, 2], power: 2.4, colour: '#ffe2ba' }],
  },
  sound: { pitch: 420, ring: 0.07, click: 0.5, partials: [1, 1.72, 2.9], wave: 'triangle' },
} satisfies Theme as Theme;
