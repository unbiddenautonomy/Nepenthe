/** The page. `?record` opens the tool that a person teaches with, and `?bench` the one that measures a device. */
import './room.css';
import { benchMode } from './bench.ts';
import { recordMode } from './record.ts';
import { roomMode } from './room.ts';

const root = document.getElementById('app')!, asked = new URLSearchParams(location.search), mode = document.documentElement.dataset['mode'];
if (asked.has('bench') || mode === 'bench') void benchMode(root); else if (asked.has('record') || mode === 'record') recordMode(root); else roomMode(root);
