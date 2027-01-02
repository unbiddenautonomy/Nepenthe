"""Script fonts as handwriting: every letter's lines put in the order and the direction a pen would take, learned from how people write the same letter.
Writes fontpk/pen.json: {font: {letter: {'b': [strokes the pen makes in one go], 'l': [dots and crosses], 'w': width}}}, 700 units to the top of an h."""
import glob, itertools, json, os, re, random, sys
import numpy as np
import cur, gen5 as g5
from gen5 import dense
HW = '/home/user/hw/'; SRC = HW + 'fontpk/svg-fonts/fonts/'; AZ = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ'
JOINED = ['EMSAllure', 'EMSCapitol', 'EMSDecorousScript', 'EMSLeague', 'EMSSwiss', 'EMSPepita', 'HersheyScript1']      # letters meet
LOOSE = ['EMSBird', 'EMSFelix', 'EMSInvite', 'EMSLittlePrincess', 'EMSNeato', 'EMSCasualHand']                          # slanted hands whose letters stand close
HELD = ['EMSSociety', 'EMSBrush', 'EMSQwandry']                                                                        # never practised on: the font test
N = 32


def glyphs(name):
    p = glob.glob(f'{SRC}*/{name}.svg')[0]; g = {}
    for m in re.finditer(r'<glyph\b([^>]*)>', open(p).read()):
        a = dict(re.findall(r'([\w-]+)="([^"]*)"', m[1])); u = a.get('unicode', '')
        if len(u) != 1 or u not in AZ: continue
        S = []
        for c, x, y in re.findall(r'([ML])\s*(-?[\d.]+)[ ,]+(-?[\d.]+)', a.get('d', '')):
            if c == 'M': S.append([])
            S[-1].append((float(x), -float(y)))
        S = [np.array(s, np.float32) for s in S if len(s) > 1]
        if S: g[u] = (S, float(a.get('horiz-adv-x', 500)))
    k = 700 / -min(float(s[:, 1].min()) for s in g['h'][0]); return {c: ([s * k for s in S], a * k) for c, (S, a) in g.items()}


def path(S):
    """a letter as a row of N points, evenly along the ink, in its own box"""
    P = [dense(s, 12) for s in S]; q = np.concatenate(P); i = np.linspace(0, len(q) - 1, N).round().astype(int); lo, hi = q.min(0), q.max(0); return ((q[i] - (lo + hi) / 2) / max(float((hi - lo).max()), 1)).astype(np.float32)


def templates():
    """how the practice people draw each letter, alone and inside a joined word"""
    T = {c: [] for c in AZ}; C = g5.chars('train')
    for w, v in C.items():
        if w.startswith('f_'): continue
        for c, l in v.items():
            if c in T: T[c] += [path(S) for S in l[:6]]
    W, _ = cur.load('train')
    for v in W.values():
        for o in v:
            if o['most'] < 3: continue
            for k, c in enumerate(o['t']):
                S, *_ = cur.piece(o, k, k); S = [s for s, _ in S if len(s) > 1]
                if S and c in T: T[c].append(path(S))
    r = random.Random(1); return {c: np.stack(r.sample(l, min(len(l), 700))) for c, l in T.items() if l}


def turns(s):
    """a stroke both ways round; a closed one also from other starting points"""
    o = [s, s[::-1]]
    if np.hypot(*(s[0] - s[-1])) < 45 and len(s) > 5:
        q = dense(s, 25); q[-1] = q[0]
        for k in range(1, 8): i = len(q) * k // 8; z = np.concatenate([q[i:-1], q[:i + 1]]); o += [z, z[::-1]]
    return o


def order(S, T):
    """the order and directions nearest to how people draw this letter, with little travel in the air"""
    S = sorted(S, key=lambda s: -np.ptp(s, 0).max())[:5]; best = (9e9, None); opts = [turns(s) if len(S) < 4 else [s, s[::-1]] for s in S]; size = np.ptp(np.concatenate(S), 0).max()
    for per in itertools.permutations(range(len(S))):
        for ch in itertools.product(*[opts[i] for i in per]):
            d = np.sqrt(((T - path(ch)) ** 2).sum(2)).mean(1); near = float(np.sort(d)[:5].mean()); air = sum(float(np.hypot(*(b[0] - a[-1]))) for a, b in zip(ch, ch[1:])) / size
            v = near + .02 * air
            if v < best[0]: best = (v, [np.array(q) for q in ch])
    return best


def one_go(S, c):
    """strokes that touch become one: the pen goes back along its own line to where the next part begins. Dots and crosses come later"""
    big = max(range(len(S)), key=lambda i: len(dense(S[i], 12))); al = np.concatenate(S); top, h = al[:, 1].min(), np.ptp(al[:, 1]); body = []; late = []
    for i, s in enumerate(S):
        w, t = np.ptp(s, 0)
        if i != big and c in 'ijtfz' and (max(w, t) < 130 or t < .45 * w): late.append(s); continue
        if body:
            a = dense(body[-1], 12); d = np.hypot(*(a - s[0]).T); k = int(d.argmin())
            if d[k] < 60: body[-1] = np.concatenate([a, a[k:-1][::-1], s]) if len(a) - k > 3 else np.concatenate([a, s]); continue
        body.append(s)
    return body, late


if __name__ == '__main__':
    T = templates(); O = {}; from multiprocessing import Pool
    names = JOINED + LOOSE + HELD; F = {n: glyphs(n) for n in names}; todo = [(n, c) for n in names for c in F[n] if c in T]
    def go(a): n, c = a; return order(F[n][c][0], T[c])
    with Pool(os.cpu_count()) as p: R = p.map(go, todo, 4)
    for (n, c), (v, S) in zip(todo, R):
        b, l = one_go(S, c); O.setdefault(n, {})[c] = dict(b=[dense(q, 15).astype(float).round(1).tolist() for q in b], l=[dense(q, 15).astype(float).round(1).tolist() for q in l], w=round(float(F[n][c][1]), 1), d=round(float(v), 3))
    json.dump(O, open(HW + 'fontpk/pen.json', 'w')); print({n: (len(v), round(float(np.mean([x['d'] for x in v.values()])), 3), sum(len(x['b']) > 1 for x in v.values())) for n, v in O.items()}, 'no model for', [c for c in AZ if c not in T])
