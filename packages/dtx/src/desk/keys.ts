/** Every key the desk listens to. Single keys act on the pane that has the keyboard, and the visitor may move any of them. */
export const ACTIONS = {
  command: ['/', 'Open the command line', 'Desk'], commandToo: ['Mod+k', 'Open the command line, from anywhere', 'Desk'], keys: ['?', 'Show the keys', 'Desk'],
  undo: ['Mod+z', 'Undo a change to the layout or a setting', 'Desk'], redo: ['Mod+Shift+z', 'Do it again', 'Desk'],
  pause: ['Space', 'Pause the market, or go on', 'Time'], step: ['.', 'Step one second', 'Time'], skip: ['n', 'Skip to the next event', 'Time'], direct: ['a', 'Let the director set the pace', 'Time'], faster: ['>', 'Hold a faster speed', 'Time'], slower: ['<', 'Hold a slower speed', 'Time'], now: ['0', 'Look at now again', 'Time'],
  buy: ['b', 'Buy the name in this pane', 'Trade'], sell: ['s', 'Sell the name in this pane', 'Trade'], depth: ['d', 'Open its depth', 'Trade'], chart: ['g', 'Open its chart', 'Trade'],
  lens: [']', 'Turn the chart to the next lens', 'Chart'], lensBefore: ['[', 'Turn it to the lens before', 'Chart'], studies: ['i', 'Choose the chart’s studies', 'Chart'], draw: ['t', 'Bring out the drawing tools, or put them away', 'Chart'],
  zoom: ['z', 'Give this pane the whole desk, or give it back', 'Panes'], flip: ['f', 'Turn this pane to its numbers, or back', 'Panes'], close: ['Shift+x', 'Close this pane', 'Panes'],
  left: ['Shift+ArrowLeft', 'Go to the pane on the left', 'Panes'], right: ['Shift+ArrowRight', 'Go to the pane on the right', 'Panes'], up: ['Shift+ArrowUp', 'Go to the pane above', 'Panes'], down: ['Shift+ArrowDown', 'Go to the pane below', 'Panes'],
  moveLeft: ['Mod+Shift+ArrowLeft', 'Move this pane left', 'Panes'], moveRight: ['Mod+Shift+ArrowRight', 'Move this pane right', 'Panes'], moveUp: ['Mod+Shift+ArrowUp', 'Move this pane up', 'Panes'], moveDown: ['Mod+Shift+ArrowDown', 'Move this pane down', 'Panes'],
  nextTab: ['`', 'Bring the next tab to the front', 'Panes'],
} as const satisfies Record<string, readonly [string, string, string]>;
export type Action = keyof typeof ACTIONS;
export type Keys = Partial<Record<Action, string>>;
export const ACTION_NAMES = Object.keys(ACTIONS) as Action[];

export const keyFor = (action: Action, mine: Keys): string => mine[action] ?? ACTIONS[action][0];
/** What a key press is called. A sign such as ? already says that Shift was down, and a letter does not. */
export function pressed(e: Pick<KeyboardEvent, 'key' | 'ctrlKey' | 'metaKey' | 'shiftKey' | 'altKey'>): string | undefined {
  if (['Shift', 'Control', 'Meta', 'Alt', 'AltGraph', 'Dead', 'Process', 'Unidentified'].includes(e.key) || e.altKey) return undefined;
  const key = e.key === ' ' ? 'Space' : e.key.length === 1 ? e.key.toLowerCase() : e.key, letter = /^[a-z]$/.test(key) || key.length > 1;
  return `${e.ctrlKey || e.metaKey ? 'Mod+' : ''}${e.shiftKey && letter ? 'Shift+' : ''}${key}`;
}
/** A key the visitor moved goes before one that came with the desk, which may be newer than their choice. */
export const actionOn = (key: string, mine: Keys): Action | undefined => ACTION_NAMES.find((a) => mine[a] === key) ?? ACTION_NAMES.find((a) => !mine[a] && ACTIONS[a][0] === key);

const SIGNS: Record<string, string> = { ArrowLeft: '←', ArrowRight: '→', ArrowUp: '↑', ArrowDown: '↓' };
/** How a key is written on the screen. */
export const written = (key: string, mac: boolean): string => key.split('+').map((k) => (k === 'Mod' ? (mac ? '⌘' : 'Ctrl') : SIGNS[k] ?? (k.length === 1 ? k.toUpperCase() : k))).join(' ');
/** Keys a browser or a screen reader needs, which the desk leaves alone. */
export const TAKEN = new Set(['Tab', 'Shift+Tab', 'Enter', 'Escape', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End', 'PageUp', 'PageDown', 'Backspace', 'Delete', 'Mod+c', 'Mod+v', 'Mod+x', 'Mod+a', 'Mod+r', 'Mod+t', 'Mod+w', 'Mod+n', 'Mod+l', 'Mod+f', 'Mod+p']);
