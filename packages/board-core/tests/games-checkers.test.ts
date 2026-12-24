import { Checkers } from '../src/checkers.ts';
import { randomGames } from './random-games.ts';
randomGames('checkers', () => new Checkers());
