/** The page. `?record` opens the tool that a person teaches with. The room itself arrives in slice 7. */
import './room.css';
import { recordMode } from './record.ts';

recordMode(document.getElementById('app')!);
