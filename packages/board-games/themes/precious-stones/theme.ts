import type { Theme } from '../types.ts';

export default {
  id: 'precious-stones', name: 'Precious stones', order: 3, about: 'Diamond and sapphire in a dark room',
  page: {
    ground: '#14121d', ground2: '#07060b', ink: '#efedf8', soft: '#aaa5c0', hair: 'rgb(239 237 248 / .2)', mark: '#2fd694', alarm: '#ff4d6b', good: '#6fe3b4',
    key: '#d9b566', onKey: '#17110a', flare: 100, weight: 340, dark: true,
  },
  flat: {
    squareLight: 'pearl', squareDark: 'onyx', pointA: '#0f8a5f', pointB: '#e6e3ea', bed: 'onyx', frame: '#16131c', line: '#c9a45a',
    light: ['#ffffff', '#b9cfe6', '#1b2233', '#c9a45a'], dark: ['#3d6bff', '#081a63', '#dfe8ff', '#e8c879'],
    dice: '#c01236', pips: '#ffffff', crown: '#e0b75f',
  },
  solid: {
    light: { colour: '#ffffff', rough: 0.02, gem: { ior: 2.2, glow: '#ffffff', deep: '#6f86a6', clear: true } },
    dark: { colour: '#0b2bb0', rough: 0.03, gem: { ior: 1.77, glow: '#2456e8', deep: '#020a38' } },
    lightTrim: { colour: '#c79a45', rough: 0.22, metal: 1 },
    darkTrim: { colour: '#f0cf86', rough: 0.18, metal: 1 },
    squareLight: { map: 'pearl', colour: '#d8d4dc', rough: 0.24, polish: 0.5, scale: 3 },
    squareDark: { map: 'onyx', rough: 0.14, polish: 0.8, scale: 5 },
    frame: { map: 'onyx', rough: 0.12, polish: 0.9, scale: 7 },
    line: { colour: '#d9b05e', rough: 0.2, metal: 1 },
    pointA: { colour: '#0a7d55', rough: 0.05, gem: { ior: 1.58, glow: '#1fd08b', deep: '#023a26' } },
    pointB: { map: 'pearl', rough: 0.22, polish: 0.5, scale: 3 },
    bed: { map: 'onyx', rough: 0.2, polish: 0.5, scale: 7 },
    dice: { colour: '#b80d30', rough: 0.03, gem: { ior: 1.77, glow: '#ff2f58', deep: '#4a0212' } },
    pips: { colour: '#ffffff', rough: 0.05, gem: { ior: 2.2, glow: '#ffffff', deep: '#c9d8ea' } },
    crown: { colour: '#e6bd66', rough: 0.16, metal: 1 },
    jewel: { colour: '#b80d30', rough: 0.03, gem: { ior: 1.77, glow: '#ff2f58', deep: '#4a0212' } },
    table: { colour: '#17141f', rough: 0.55 },
  },
  facets: true,
  frame: 'block',
  cup: { colour: '#d9b05e', rough: 0.2, metal: 1 },
  light: {
    sky: '#1a1826', room: 1, key: '#ffffff', keyPower: 2.4, keyFrom: [-4, 12, -5], fill: 0.5, exposure: 1.05, pool: 0.8, sparkle: true,
    windows: [
      { at: [-5, 9, -4], size: [1.2, 1.2], power: 60, colour: '#ffffff' }, { at: [4, 10, -5], size: [0.8, 0.8], power: 70, colour: '#fff1da' }, { at: [7, 7, 2], size: [0.7, 0.7], power: 60, colour: '#dbe8ff' },
      { at: [-8, 5, 3], size: [0.9, 2.4], power: 26, colour: '#cfe0ff' }, { at: [0, 11, 3], size: [1, 1], power: 50, colour: '#ffffff' }, { at: [2, 8, 8], size: [2.4, 0.8], power: 18, colour: '#ffe7c4' }, { at: [-3, 6, 9], size: [0.6, 0.6], power: 50, colour: '#ffffff' },
      { at: [9, 3, -6], size: [0.8, 3], power: 14, colour: '#ffd9e2' },
    ],
  },
  sound: { pitch: 2350, ring: 0.16, click: 0.25, partials: [1, 2.76, 5.4], wave: 'sine' },
} satisfies Theme as Theme;
