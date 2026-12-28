/** The page. `?record` opens the tool that a person teaches with, and `?bench` the one that measures a device. */
import './room.css';
import { benchMode } from './bench.ts';
import { readInk } from './look.ts';
import { recordMode } from './record.ts';
import { fetchFloor } from './recorded.ts';
import { roomMode } from './room.ts';
import { fetchSetting } from './setting.ts';
import { openLine } from './site.ts';

readInk();
const root = document.getElementById('app')!, asked = new URLSearchParams(location.search), mode = document.documentElement.dataset['mode'];
if (asked.has('bench') || mode === 'bench') void benchMode(root); else if (asked.has('record') || mode === 'record') recordMode(root); else {
  const line = openLine(), setting = await fetchSetting();
  try { roomMode(root, setting, setting.level === 'recorded' ? await fetchFloor() : null, line); } catch (e) { root.textContent = (e as Error).message; }
}
