/** One table: its game, whose turn it is, what the visitor has picked up, and the bot across from them. */
import { batch, createEffect, createMemo, createSignal, on, onCleanup, untrack } from 'solid-js';
import { Backgammon, Checkers, Chess, LEVELS, PRACTICE, remark, toLink, type GameId, type Hop, type Position, type Ranked, type Result, type Saved, type Side, type Step, type Thought } from '@nepenthe/board-core';
import { hireBot, Stopped } from './bot.ts';
import type { Fortune, Turn } from './ask.ts';
import { applyChanges, applyHop, firstTokens, inward, outward } from './follow.ts';
import type { Token } from './layout.ts';

export type Happening = 'move' | 'capture' | 'check' | 'crown' | 'dice' | 'win' | 'refuse';
export type Arrow = { from: number; to: number; faint?: boolean };
export type Target = { place: number; takes: boolean };
type Line = { notation: string; words: string; path: number[]; takes: boolean };
export type Shown = { ply: number; side: Side; result: Result | null; tokens: Token[]; last: number[]; glide: { id: number; stops: number[] } | null; alarm: number | null; legal: number[] };

export const freshSeed = () => crypto.getRandomValues(new Uint32Array(1))[0]!;
const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

export function createSession(id: GameId, o: { active: () => boolean; visible: () => boolean; still: () => boolean; /** Never asks a bot anything. */ quiet?: boolean; saved?: Saved | null; happen: (h: Happening, value?: number | string) => void }) {
  const bot = hireBot();
  const [seed, setSeed] = createSignal(o.saved?.seed ?? freshSeed());
  const [level, setLevelRaw] = createSignal(o.saved?.level ?? { chess: 2, checkers: 1, backgammon: 2 }[id]);
  const [you, setYou] = createSignal<Side | 'both'>(o.saved?.you ?? (id === 'checkers' ? 1 : 0));
  const [moves, setMoves] = createSignal<number[]>(o.saved?.moves ?? []);
  const [cursor, setCursor] = createSignal(moves().length);
  const [rolls, setRolls] = createSignal(o.saved?.rolls ?? []);
  const [turned, setTurned] = createSignal(you() === 1);
  const [picked, setPicked] = createSignal<number | null>(null);
  const [stops, setStops] = createSignal<number[]>([]);
  const [hops, setHops] = createSignal<Hop[]>([]);
  const [rolled, setRolled] = createSignal(moves().length ? moves().length - 1 : -1);
  const [thinking, setThinking] = createSignal(false);
  const [steps, setSteps] = createSignal<Step[]>([]);
  const [thought, setThought] = createSignal<{ ply: number; of: Thought } | null>(null);
  const [said, setSaid] = createSignal('');
  const [notice, setNotice] = createSignal('');
  const [hint, setHint] = createSignal<{ arrows: Arrow[]; text: string } | null>(null);
  const [choosing, setChoosing] = createSignal<number[] | null>(null);
  const [fortunes, setFortunes] = createSignal<Fortune[]>([]);
  const [auto, setAuto] = createSignal(false);
  const [considered, setConsidered] = createSignal<{ ply: number; list: Ranked[] } | null>(null);
  const [trouble, setTrouble] = createSignal('');

  // The game itself, played forward or back to wherever the page is looking.
  let table: Chess | Checkers | Backgammon, first: Side, played: number[], frames: Token[][], log: Line[], turns: Turn[];
  const begin = () => {
    table = id === 'chess' ? new Chess() : id === 'checkers' ? new Checkers() : new Backgammon(untrack(seed));
    if (table instanceof Backgammon) for (const r of untrack(rolls)) table.setRoll(...r);
    first = table.side; played = []; frames = [firstTokens(table)]; log = []; turns = [];
  };
  begin();
  const step = (m: number) => {
    const now = frames.at(-1)!;
    if (table instanceof Backgammon) {
      const { side, roll } = table, before = table.board, play = table.plays()[m]!, line: Line = { notation: `${roll.join('-')}: ${table.notation(m)}`, words: table.words(m), path: [], takes: false };
      let tokens = now;
      for (const h of play.hops) { const r = applyHop(tokens, side, h); tokens = r.tokens; line.path.push(r.from, r.to); line.takes ||= r.hit; }
      frames.push(tokens); log.push(line); turns.push({ board: before, side, roll: [...roll], after: play.board });
    } else {
      const changes = table.changes(m);
      log.push({ notation: table.notation(m), words: table.words(m), path: table.path(m), takes: changes.some((c) => c.do === 'take') });
      frames.push(applyChanges(now, changes));
    }
    table.play(m); played.push(m);
  };
  const goTo = (list: number[], end: number) => {
    let same = 0;
    while (same < played.length && same < end && played[same] === list[same]) same++;
    while (played.length > same) { table.undo(); played.pop(); frames.pop(); log.pop(); turns.pop(); }
    while (played.length < end) step(list[played.length]!);
  };
  const base = createMemo((): Shown => {
    seed(); rolls();
    goTo(moves(), cursor());
    const line = log.at(-1), tokens = frames.at(-1)!, board = table instanceof Backgammon ? null : table;
    const end = line?.path.at(-1), mover = line && board && line.path.length > 2 ? tokens.find((t) => t.place === end) : undefined;
    return { ply: table.ply, side: table.side, result: table.result(), tokens, last: line?.path ?? [], alarm: board?.alarm() ?? null, legal: table.result() ? [] : table.legal(), glide: mover ? { id: mover.id, stops: line!.path } : null };
  }, undefined, { equals: false });
  /** Backgammon turns are made one checker at a time, so the board also shows the hops made so far. */
  const now = createMemo((): Shown => {
    const b = base(), done = hops();
    if (!done.length) return b;
    let tokens = b.tokens;
    const last: number[] = [];
    for (const h of done) { const r = applyHop(tokens, b.side, h); tokens = r.tokens; last.push(r.from, r.to); }
    return { ...b, tokens, last };
  }, undefined, { equals: false });

  const live = () => cursor() === moves().length;
  const over = () => base().result;
  const yours = () => live() && !over() && !thinking() && (you() === 'both' || you() === base().side);
  const needsRoll = () => id === 'backgammon' && live() && !over() && rolled() < base().ply;
  const dice = createMemo(() => {
    const b = base();
    if (!(table instanceof Backgammon) || over()) return null;
    const shown = rolled() >= b.ply || !live(), left = shown ? table.partway(live() ? hops() : []).dice : [];
    return { shown, roll: table.roll, side: b.side, ply: b.ply, left, opening: b.ply === 0 };
  }, undefined, { equals: false });

  const drop = () => { setPicked(null); setStops([]); setChoosing(null); };
  const clear = () => { drop(); setHops([]); setHint(null); setNotice(''); };
  const save = (): Saved => ({ game: id, seed: seed(), level: level(), you: you(), moves: moves(), ...(rolls().length ? { rolls: rolls() } : {}) });

  /** Ways the picked checker can travel with the dice left: where it lands, and the hops that take it there. */
  const travels = (from: number): Map<number, Hop[]> => {
    const out = new Map<number, Hop[]>(), side = base().side;
    if (!(table instanceof Backgammon) || needsRoll()) return out;
    const go = (at: number, more: Hop[]) => {
      if (!(table instanceof Backgammon)) return;
      for (const h of table.partway([...hops(), ...more]).open) if (h.from === at) {
        const path = [...more, h], place = outward(side, h.from - h.die), known = out.get(place);
        if (!known || known.length > path.length) out.set(place, path);
        if (h.from - h.die >= 0) go(h.from - h.die, path);
      }
    };
    const own = inward(side, from);
    if (own !== null) go(own, []);
    return out;
  };
  /** Legal moves that begin with the picked square and the stops already tapped. */
  const matching = () => {
    if (table instanceof Backgammon || picked() === null) return [];
    const way = [picked()!, ...stops()], board = table;
    return base().legal.filter((m) => { const p = board.path(m); return way.every((s, i) => p[i] === s); });
  };
  const targets = createMemo((): Target[] => {
    const from = picked(), b = now();
    if (from === null || !yours()) return [];
    if (table instanceof Backgammon) return [...travels(from).keys()].map((place) => ({ place, takes: place < 24 && b.tokens.some((t) => t.place === place && t.side !== b.side) }));
    const board: Position = table, out = new Map<number, boolean>();
    for (const m of matching()) { const p = board.path(m); for (const s of p.slice(stops().length + 1)) out.set(s, board.changes(m).some((c) => c.do === 'take')); }
    return [...out].map(([place, takes]) => ({ place, takes }));
  }, undefined, { equals: false });
  /** Places holding a piece that can move now. In checkers this shows which pieces must take. */
  const ready = createMemo((): number[] => {
    const b = base();
    if (!yours()) return [];
    if (table instanceof Backgammon) return needsRoll() ? [] : [...new Set(table.partway(hops()).open.map((h) => outward(b.side, h.from)))];
    const board = table;
    return [...new Set(b.legal.map((m) => board.path(m)[0]!))];
  });
  const mustTake = () => id === 'checkers' && yours() && table instanceof Checkers && table.forced();

  const refuse = (why: string) => { setNotice(why); o.happen('refuse'); };
  const announce = () => {
    const line = log.at(-1), b = base();
    if (!line) return;
    setSaid(`${line.words}.${b.result ? ` The game is over: ${b.result.reason}.` : ''}`);
    o.happen(line.takes ? 'capture' : 'move', line.notation);
    if (b.alarm !== null && !b.result) o.happen('check');
    if (b.result) o.happen('win', b.result.winner === null ? 'draw' : b.result.winner === 0 ? 'light' : 'dark');
  };
  const commit = (m: number) => {
    const before = thought(), mine = you() !== 'both' && base().side === you();
    if (mine && !(table instanceof Backgammon)) lastAsked = { pos: table, move: m, before: before?.of ?? null };
    batch(() => { clear(); setMoves([...moves(), m]); setCursor(moves().length); });
    announce();
  };
  let lastAsked: { pos: Position; move: number; before: Thought | null } | null = null;
  const [comment, setComment] = createSignal('');

  const finishHops = () => {
    if (!(table instanceof Backgammon)) return;
    if (!table.partway(hops()).open.length) commit(table.find(hops()));
  };
  const travel = (path: Hop[]) => {
    drop();
    setHint(null); setNotice('');
    setHops([...hops(), ...path]);
    if (table instanceof Backgammon && table.partway(hops()).open.length) o.happen('move');
    else finishHops();
  };
  const roll = () => {
    if (!needsRoll() || !(table instanceof Backgammon)) return;
    setRolled(base().ply); setNotice(''); setHint(null);
    o.happen('dice', table.roll.join('-'));
  };

  /** A tap, a drop or a key press on a place. Returns true when it did something. */
  const tap = (place: number): boolean => {
    const b = now();
    setNotice('');
    if (!live()) { setNotice('This is a replay. Continue from here to play.'); return false; }
    if (over() || !yours()) { if (!over()) setNotice('The bot is thinking.'); return false; }
    if (needsRoll()) { roll(); return true; }
    const from = picked();
    if (from !== null && place !== from) {
      if (table instanceof Backgammon) { const path = travels(from).get(place); if (path) { travel(path); return true; } }
      else {
        const board = table, next = matching().filter((m) => board.path(m)[stops().length + 1] === place), ends = matching().filter((m) => board.path(m).at(-1) === place), found = next.length ? next : ends;
        if (found.length === 1) { commit(found[0]!); return true; }
        if (found.length > 1 && found.every((m) => board.promotion(m))) { setChoosing(found); return true; }
        if (found.length > 1) { if (next.length) setStops([...stops(), place]); else commit(found[0]!); return true; }
      }
    }
    if (ready().includes(place)) { drop(); if (place !== from) setPicked(place); return true; }
    const own = b.tokens.find((t) => t.place === place && t.side === b.side);
    if (from !== null && !own) { refuse(table instanceof Backgammon ? whyHop() : table.why(from, place)); drop(); return false; }
    drop();
    if (own) refuse(table instanceof Backgammon ? whyHop() : mustTake() ? table.why(place, place) : 'That piece has no legal move.');
    return false;
  };
  const whyHop = () => {
    if (!(table instanceof Backgammon)) return '';
    const { open, dice: left } = table.partway(hops());
    if (table.partway(hops()).board[base().side * 25 + 24]) return 'Your checker on the bar has to come in first.';
    if (!open.length) return 'No move is left with these dice.';
    return `Not with ${[...new Set(left)].join(' or ')}.`;
  };

  // The other side of the table.
  const botTurn = createMemo(() => live() && !over() && you() !== 'both' && you() !== base().side && o.active() && o.visible());
  createEffect(on([botTurn, base, level], ([mine]) => {
    if (!mine) return;
    let gone = false;
    onCleanup(() => { gone = true; bot.stop(); setThinking(false); });
    setThinking(true); setSteps([]); setTrouble('');
    const ply = base().ply, start = performance.now(), quick = o.still();
    const go = async () => {
      if (table instanceof Backgammon) {
        if (needsRoll()) { await wait(quick ? 200 : 650); if (gone) return; roll(); await wait(quick ? 200 : 900); if (gone) return; }
        const { board, side, roll: r } = table, ranked = await bot.ask({ do: 'play', board, side, roll: r, stop: level() });
        if (gone) return;
        const play = table.plays()[ranked[0]!.play]!;
        setConsidered({ ply, list: ranked.slice(0, 5) });
        if (!play.hops.length) await wait(700);
        for (const h of play.hops) { await wait(quick ? 60 : 380); if (gone) return; setHops([...hops(), h]); o.happen('move'); }
        await wait(quick ? 60 : 380);
        if (!gone) commit(ranked[0]!.play);
        return;
      }
      const t = await bot.ask({ do: 'think', game: table.id, moves: [...played], level: level(), seed: seed() }, (s) => { if (!gone) setSteps([...steps(), s]); });
      await wait(Math.max(0, (quick ? 150 : 700) - (performance.now() - start)));
      if (gone) return;
      if (lastAsked) { const { pos, move, before } = lastAsked; pos.undo(); setComment(remark(pos, move, before, t)); pos.play(move); lastAsked = null; } else setComment('');
      setThought({ ply, of: t });
      commit(t.move);
    };
    go().catch((e: Error) => { if (!(e instanceof Stopped)) console.error(e); if (!(e instanceof Stopped) && !gone) { setThinking(false); setTrouble(e.message); } });
  }));
  // A roll that allows nothing passes by itself, after a moment to read the dice.
  createEffect(() => {
    if (id !== 'backgammon' || !yours() || needsRoll() || hops().length || !(table instanceof Backgammon)) return;
    base();
    if (table.plays()[0]!.hops.length) return;
    setNotice('No legal move with this roll. The dice pass.');
    const t = setTimeout(() => commit(0), 1500);
    onCleanup(() => clearTimeout(t));
  });
  // The line of the winning chance is filled in a dozen turns at a time, in a Worker of its own.
  const fortune = id === 'backgammon' ? hireBot() : bot;
  createEffect(on([base, fortunes, o.active], () => {
    const have = fortunes().length, key = moves();
    if (id !== 'backgammon' || o.quiet || !o.active() || have >= turns.length) return;
    fortune.ask({ do: 'fortune', turns: turns.slice(have, have + 12) }).then((f) => { if (moves() === key && fortunes().length === have) setFortunes([...fortunes(), ...f]); }, () => {});
  }));

  // Replays.
  createEffect(() => {
    if (!auto() || !o.visible()) return;
    if (live()) { setAuto(false); return; }
    const t = setTimeout(() => { setCursor(cursor() + 1); announce(); }, id === 'backgammon' ? 1200 : 900);
    onCleanup(() => clearTimeout(t));
  });
  const cut = (list: number[]) => batch(() => { bot.stop(); clear(); setThought(null); setComment(''); setSteps([]); setConsidered(null); lastAsked = null; setFortunes(fortunes().slice(0, list.length)); setMoves(list); setCursor(list.length); setRolled(Math.min(rolled(), list.length)); });

  return {
    id, now, base, moves, cursor, seed, level, you, turned, picked, targets, ready, mustTake, hint, notice, said, thinking, steps, thought, comment, choosing, fortunes, dice, hops, trouble, auto, considered, rolled, live, over, yours, needsRoll, save,
    first: () => first,
    log: () => { base(); return log; },
    turns: () => { base(); return turns; },
    link: () => toLink(save()),
    /** Reads the game as it stood at some ply, then puts it back. */
    lookAt<T>(ply: number, read: (t: Chess | Checkers | Backgammon) => T): T {
      base();
      const rest = played.slice(ply);
      for (const _ of rest) table.undo();
      try { return read(table); } finally { for (const m of rest) table.play(m); }
    },
    tap, roll, drop, commit,
    /** Picks a piece up for a drag. False when it cannot move. */
    lift(place: number) { if (!yours() || needsRoll() || !ready().includes(place)) return false; if (picked() !== place) { drop(); setPicked(place); } return true; },
    turnBoard: () => setTurned(!turned()),
    setLevel(v: number) { bot.stop(); setLevelRaw(Math.max(0, Math.min((id === 'backgammon' ? PRACTICE : LEVELS[id]).length - 1, v))); },
    setYou(v: Side | 'both') { bot.stop(); clear(); setYou(v); if (v !== 'both') setTurned(v === 1); },
    fresh() { batch(() => { bot.stop(); setSeed(freshSeed()); setRolls([]); begin(); setRolled(-1); setAuto(false); cut([]); setSaid('A new game.'); }); },
    load(g: Saved, replay: boolean) {
      batch(() => {
        bot.stop(); setAuto(false); setSeed(g.seed); setRolls(g.rolls ?? []); begin(); setLevelRaw(g.level); setYou(g.you); setTurned(g.you === 1); setFortunes([]);
        cut(g.moves); setRolled(g.moves.length - 1);
        if (replay) setCursor(0);
      });
    },
    takeBack() {
      setAuto(false);
      if (hops().length && yours()) { drop(); setHops(hops().slice(0, -1)); return; }
      let n = moves().length;
      if (!n) return;
      do n--; while (n > 0 && you() !== 'both' && ((first ^ (n & 1)) as Side) !== you());
      cut(moves().slice(0, n));
      setSaid('Taken back.');
    },
    canTakeBack: () => live() && (moves().length > (you() !== 'both' && first !== you() ? 1 : 0) || hops().length > 0),
    async askHint() {
      if (!yours() || needsRoll()) return;
      setHint({ arrows: [], text: 'Looking…' });
      const ply = base().ply;
      try {
        if (table instanceof Backgammon) {
          const { board, side, roll: r } = table, best = (await bot.ask({ do: 'play', board, side, roll: r, stop: PRACTICE.length - 1 }))[0]!, play = table.plays()[best.play]!;
          if (base().ply !== ply) return;
          setHint({ arrows: play.hops.map((h) => ({ from: outward(side, h.from), to: outward(side, h.from - h.die) })), text: `The most practised bot would play ${table.notation(best.play)}.` });
        } else {
          const t = await bot.ask({ do: 'think', game: table.id, moves: [...played], level: LEVELS[table.id].length - 2, seed: seed() });
          if (base().ply !== ply) return;
          const path = table.path(t.move);
          setHint({ arrows: path.slice(1).map((to, i) => ({ from: path[i]!, to })), text: `You could ${table.idea(t.move)}.` });
        }
      } catch (e) { if (!(e instanceof Stopped)) setHint({ arrows: [], text: (e as Error).message }); }
    },
    clearHint: () => setHint(null),
    askAll() { if (!(table instanceof Backgammon)) throw new Error('only backgammon has three players'); const { board, side, roll: r } = table; return fortune.ask({ do: 'all', board, side, roll: r }); },
    /** Uses a roll of real dice for the turn that is about to be thrown. */
    realDice(a: number, b: number) {
      if (!(table instanceof Backgammon) || !needsRoll() || !yours() || (base().ply === 0 && a === b)) return;
      const next: [number, number, number] = [base().ply, a, b];
      table.setRoll(...next); setRolls([...rolls(), next]); roll();
    },
    goTo(n: number) { setAuto(false); clear(); setCursor(Math.max(0, Math.min(moves().length, n))); },
    play: () => { if (live()) setCursor(0); setAuto(true); },
    pause: () => setAuto(false),
    continueHere() { const n = cursor(); setAuto(false); cut(moves().slice(0, n)); setRolled(n - 1); },
  };
}
export type Session = ReturnType<typeof createSession>;
