import { Chess } from '../src/chess.ts';
import { randomGames } from './random-games.ts';
randomGames('chess', () => new Chess());
