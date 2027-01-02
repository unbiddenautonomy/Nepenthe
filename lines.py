"""Practice lines for the reader that reads joined writing. A line is what the page has: strokes in the order they were drawn.
usage: lines.py <out.npz> <how many> <seed> <mix>     mix: real:stitched:cut:print:linked:script, such as 2:2:1:4:1:.5"""
import json, os, random, re, sys
import numpy as np
from multiprocessing import Pool
import cur, fonts, gen5 as g5
from gen5 import shape, hand, dense, steady, box, AB
HW = '/home/user/hw/'; NMAX = 900; LONG = 600; MOUSE, CAPS, HARD = [float(os.environ.get(k) or v) for k, v in (('MOUSE', .5), ('CAPS', 0), ('HARD', 0))]; G = {}


def load(part):
    """people's single letters and their joined words; the 40 set-aside words are in nobody's practice"""
    G['W'], _ = cur.load(part); G['C'] = g5.chars(part); new = cur.new_words()
    if part != 'test':
        for w in cur.MOVED: G['C'].pop(w, None)
    G['cw'] = [w for w in G['C'] if len(G['C'][w]) >= 20]; G['dw'] = [w for w in G['C'] if '7' in G['C'][w]]; G['ww'] = list(G['W'])
    G['ix'] = {w: cur.index(v) for w, v in G['W'].items()}
    G['J'] = [w for w, v in G['W'].items() if sum(o['most'] >= 3 for o in v) > 40]           # people with enough joins to make words from
    if part != 'test' and os.environ.get('OWN'):                          # one more person, from a file that stays on this machine (own.py)
        own = json.load(open(os.environ['OWN'])); own = [{**o, 'S': [np.array(q, np.float32) for q in o['S']], 'cut': [np.array(q, np.float32) for q in o['cut']], 'home': {int(k): v for k, v in o['home'].items()}} for o in own]
        G['W']['own'] = own; G['ix']['own'] = cur.index(own); G['OWN'] = float(os.environ.get('SHARE') or .15)
    import gen; G['S'] = pens(); G['L'] = [w for w in gen.words() if w not in new]; g5.G['L'] = G['L']


def pens():
    """the script fonts as pen strokes (fonts.py), every one as tall in its small letters as the next: {font: {letter: (strokes in one go, dots and crosses, width)}}"""
    F = json.load(open(HW + 'fontpk/pen.json')); o = {}
    for n, g in F.items():
        k = 330 / np.ptp(np.concatenate([np.array(q) for q in g['u']['b']])[:, 1]); k = (k + 2) / 3                     # halfway to one height: some hands do have tall loops
        o[n] = {c: ([np.array(q, np.float32) * k for q in v['b']], [np.array(q, np.float32) * k for q in v['l']], v['w'] * k) for c, v in g.items()}
    return o


def script(t, r, rng, hard, font=None):
    """a word in a script font, the pen down from letter to letter"""
    n = font or r.choice(fonts.JOINED * 2 + fonts.LOOSE); F = G['S'][n]; E = G['S'][r.choice(fonts.JOINED)] if not font and r.random() < .3 else F; Z = []; late = []; X = 0.; t = ''.join(c for c in t if c in F)
    wide = r.uniform(.9, 1.3); join = .95 if n in fonts.JOINED + fonts.HELD else r.choice((.4, .9, 1)); wait = r.choice((.05, .25, 1))
    for i, c in enumerate(t):
        b, l, a = (E if r.random() < .25 else F)[c]; S = shape([q + [X, 0] for q in b + l], r, rng, hard * .5); X += a * wide; m, l = S[:len(b)], S[len(b):]; q = m[0]
        if Z and r.random() < (join if t[i - 1].islower() else join * .6):
            e = Z[-1][-1]
            if e[1] < -210 and q[0, 1] > e[1] + 90 and r.random() < .8:                                              # o, b, v and w end high: the next letter starts there and leaves out its lead-in
                up = np.flatnonzero(q[:len(q) * 2 // 5, 1] < e[1] + 60)
                if len(up): q = q[up[0]:]
            Z = Z[:-1] + linked([Z[-1:], [q]], r) if np.hypot(*(q[0] - e)) < 420 else Z + [q]
        else: Z.append(q)
        Z += m[1:]; late += l
        if r.random() < wait: Z += late; late = []
    return t, Z + late


TRICKY = re.compile('r[iunmver]|[mnuw][mnuw]|[vbklz]|ir|ur|ar|tb|lt|ci|cl|vv|rz')


def pick(r):
    """a word to write. HARD of the time it is the one of three with the most letters that look alike"""
    L = G['L']; return max(r.sample(L, 3), key=lambda w: len(TRICKY.findall(w)) / len(w)) if r.random() < HARD else r.choice(L)


def tricky(r, n):
    """letters that make no word, the ones that look alike twice as often"""
    return ''.join(r.choice('rrimmnnuwwvvbbkllzzte') if r.random() < HARD * .6 else r.choice(AB[10:]) for _ in range(n))


def rdp(q, e):
    """the corner points of a line: what is left when everything nearer than e to a straight run is dropped"""
    keep = np.zeros(len(q), bool); keep[[0, -1]] = True; todo = [(0, len(q) - 1)]
    while todo:
        a, b = todo.pop()
        if b - a < 2: continue
        d = q[b] - q[a]; n = float(np.hypot(*d)); v = q[a + 1:b] - q[a]; h = np.abs(v[:, 0] * d[1] - v[:, 1] * d[0]) / n if n > 1e-3 else np.hypot(v[:, 0], v[:, 1]); i = int(h.argmax())
        if h[i] > e: i += a + 1; keep[i] = True; todo += [(a, i), (i, b)]
    return q[keep]


def mouse(S, r, rng):
    """the ways of a mouse: straight runs between corners, dots drawn as little circles or dashes beside the letter, crosses too long"""
    o = []; sq = r.random() < .6; e = r.uniform(10, 42); ring = r.random()
    for q in S:
        lo, hi = q.min(0), q.max(0); w, h = hi - lo
        if w < 130 and h < 130 and len(S) > 1:                                  # a dot
            k = r.random(); c = (lo + hi) / 2 + [r.gauss(0, 45), r.gauss(-5, 35)]
            if k < (.75 if ring < .5 else .1):
                n = r.randint(7, 14); a = np.linspace(0, r.choice((-1, 1)) * r.uniform(5, 8.5), n) + r.uniform(0, 6.3); R = r.uniform(16, 62)
                q = c + np.stack([np.cos(a) * R * r.uniform(.7, 1.5), np.sin(a) * R * r.uniform(.5, 1.1)], 1)
            elif k < .9: a = r.uniform(-.6, 2.2); d = np.array([np.cos(a), np.sin(a)]) * r.uniform(8, 60); q = np.stack([c - d, c, c + d])
            o.append(q.astype(np.float32)); continue
        if w > 120 and h < w * .3 and len(S) > 1: c = (lo + hi) / 2; q = (q - c) * [r.uniform(.8, 1.9), 1] + c + [r.gauss(0, 30), r.gauss(0, 20)]   # a cross
        if sq and len(q) > 4:
            k = rdp(dense(np.asarray(q, np.float32), 20), e); k = k + rng.standard_normal(k.shape) * e * .35
            q = dense(k.astype(np.float32), 24)
            if r.random() < .6 and len(q) > 4: q = np.concatenate([q[:1], (q[:-2] + 2 * q[1:-1] + q[2:]) / 4, q[-1:]])
        o.append(np.asarray(q, np.float32))
    return o


def linked(S, r):
    """the button stays down between two letters: the last stroke of one runs on into the first of the next"""
    a, b = S; p, q = a[-1], b[0]; d = q[0] - p[-1]; n = max(3, int(np.hypot(*d) / 30)); t = np.linspace(0, 1, n + 2)[1:-1, None]
    dip = np.array([0, r.uniform(-.1, .35) * abs(float(d[0]))], np.float32)
    return [*a[:-1], np.concatenate([p, p[-1] + d * t + 4 * t * (1 - t) * dip, q]).astype(np.float32), *b[1:]]


def word_print(t, w, r, rng, hard, g0, link=0.):
    """a word from one person's single letters, as in the last round. `link`: how often the pen stays down between two"""
    C = G['C'][w]; mix = r.random() < .35; Z = []; late = []; X = 0.; big = 0.; got = ''
    for ch in t:
        v = G['C'][r.choice(G['cw'])] if mix else C
        if ch.isdigit() and (ch not in v or r.random() < .5): v = G['C'][r.choice(G['dw'])]
        if ch not in v: v = next((G['C'][x] for x in r.sample(G['cw'], len(G['cw'])) if ch in G['C'][x]), None)
        if v is None: continue
        S = shape(r.choice(v[ch]), r, rng, hard); z = np.exp(r.gauss(0, .05 + .07 * hard)); dy = r.gauss(0, 18 + 36 * hard); S = [q * z + [0, dy] for q in S]; lo, hi = box(S)
        if got: g = g0 * r.uniform(.5, 1.5) + r.gauss(0, 30); g = min(max(g, -.35 * min(hi[0] - lo[0], 300)), 320); big = max(big, g); X += g
        S = [q + [X - lo[0], 0] for q in S]; X += hi[0] - lo[0]; got += ch
        join = link and Z and r.random() < link
        if len(S) > 1 and r.random() < (.6 if link else .12): late.append(S.pop())
        if r.random() < .05 * (1 + hard): q = S[r.randrange(len(S))]; q = hand(q, r, rng, hard) + rng.standard_normal(2) * 22; a = r.randint(0, len(q) // 3); (late if r.random() < .5 else S).append(q[a:] if r.random() < .5 else q)
        if len(S) > 1 and r.random() < .07 * hard: a = S.pop(0); b = S.pop(0); S.insert(0, np.concatenate([a, b]))
        elif r.random() < .05 * hard:
            b = S.pop()
            if len(b) > 8: m = r.randint(3, len(b) - 4); S += [b[:m], b[m + r.randint(0, 1):]]
            else: S.append(b)
        Z = Z[:-1] + linked([Z[-1:], S], r) if join else Z + S
    return got, Z + late, big


def capital(t, S, r):
    """somebody's capital in front of a joined word, which then starts with its second letter's neighbour"""
    for _ in range(20):
        C = G['C'][r.choice(G['cw'])]; c = r.choice(AB[10:]).upper()
        if c in C: break
    else: return t, S
    K = [q.copy() for q in r.choice(C[c])]; a, b = box(K); lo, _ = box(S); d = [lo[0] - b[0] - r.uniform(0, 90), 0]; K = [q + d for q in K]
    return c + t, linked([K, S], r) if r.random() < .4 and np.hypot(*(S[0][0] - K[-1][-1])) < 420 else K + S


def slips(S, r, p):
    """the button lets go for a moment in the middle of a long stroke"""
    o = []
    for q in S:
        if len(q) > 60 and r.random() < p: m = r.randint(15, len(q) - 15); o += [q[:m], q[m + r.randint(0, 2):]]
        else: o.append(q)
    return o


def line(r, rng, mix, hard=None, only=None):
    hard = r.choice((0, .35, .7, 1, 1.3)) if hard is None else hard; nw = r.choices((1, 2, 3, 4), (.46, .28, .15, .11))[0]; mus = r.random() < MOUSE; T = []; Z = []; X = 0.
    dr = r.gauss(0, .03 + .03 * hard); g0 = r.choice((r.uniform(-60, 90), r.uniform(-20, 180), r.uniform(60, 260))); big = 60.
    cw = r.choice(G['cw']); ww = r.choice(G['ww']); jw = r.choice(G['J']); joined = False
    if r.random() < G.get('OWN', 0): ww = jw = 'own'; only = only or r.choices(('real', 'made'), (1, 1.5))[0]
    for k in range(nw):
        kind = only or r.choices(('real', 'made', 'cut', 'print', 'linked', 'script')[:len(mix)], mix)[0]; gap = 0.
        if kind in ('real', 'cut'):
            o = r.choice(G['W'][ww]); t = o['t']; S = shape(o['S' if kind == 'real' else 'cut'], r, rng, hard * .6); z = r.uniform(.85, 1.15); S = [q * z for q in S]
        elif kind == 'made':
            t = None if r.random() < .5 else pick(r)[:11]; m = cur.stitch(G['W'][jw], G['ix'][jw], r, t)
            if m is None: return None
            t, S = m
            if r.random() < CAPS: t, S = capital(t, S, r)
            S = shape(S, r, rng, hard * .6); z = r.uniform(.85, 1.15); S = [q * z for q in S]
        elif kind == 'script':
            t = pick(r)[:10] if r.random() < .8 else tricky(r, r.randint(2, 6)); t, S = script(t.capitalize() if r.random() < CAPS else t, r, rng, hard); z = r.uniform(.8, 1.15); S = [q * z for q in shape(S, r, rng, hard * .6)]
        else:
            t = pick(r)[:8] if kind == 'linked' and r.random() < .5 else g5.text(r)
            t, S, gap = word_print(t.capitalize() if kind == 'linked' and r.random() < CAPS else t, cw, r, rng, hard, g0, r.choice((.5, .9, 1)) if kind == 'linked' else 0.)
            if not t: return None
        if mus: S = mouse(S, r, rng)
        if kind in ('real', 'made', 'linked', 'script'): joined = True; S = slips(S, r, .04 + .08 * hard)
        lo, hi = box(S); big = max(big, gap)
        if k: X += max(big * 1.35 + r.uniform(70, 380), r.uniform(230, 1000))
        Z += [q + [X - lo[0], 0] for q in S]; X += hi[0] - lo[0]; T.append(t)
    sl = r.gauss(.02, .2 if joined else .12); px = r.uniform(38, 95) / 700 * (r.uniform(1, 1.35) if joined else 1); o = []
    for q in Z:
        q = hand(q, r, rng, hard); q = np.stack([q[:, 0] - sl * q[:, 1], q[:, 1] + dr * q[:, 0]], 1) * px; o.append(np.round(q) if r.random() < .7 else q)
    return ' '.join(T).lower(), o


def size(ys, w, t):
    """how tall the writing in one group of strokes is. A wide group is a joined word: its tall and deep letters are left out of the measure"""
    if w <= 1.5 * t: return t
    ys = np.sort(ys); n = len(ys) - 1; return min(t, float(ys[int(.9 * n + .5)] - ys[int(.1 * n + .5)]) / .8)


def prep(S, wob=1.):
    """strokes to a row of points: x and y in heights of the writing, which stroke, which group of strokes, the gap before the group"""
    S = [steady(np.asarray(s, np.float32)[:, :2]) for s in S if len(s)]; B = [(q[:, 0].min(), q[:, 1].min(), q[:, 0].max(), q[:, 1].max()) for q in S]
    hh = max(max(b[3] for b in B) - min(b[1] for b in B), 12.)
    if len(S) > 1:
        big = [max(b[2] - b[0], b[3] - b[1]) > 5 for b in B]
        if any(big):
            a1 = min(b[1] for b, g in zip(B, big) if g); a3 = max(b[3] for b, g in zip(B, big) if g); keep = [g or b[1] < a1 + (a3 - a1) * .45 for b, g in zip(B, big)]; S = [s for s, k in zip(S, keep) if k]; B = [b for b, k in zip(B, keep) if k]
    C = []; m = hh * .08
    for i, b in enumerate(B):
        best = None; bv = 0
        for c in C:
            ov = min(b[2], c[2]) - max(b[0], c[0]) + m; w = min(b[2] - b[0], c[2] - c[0]) + m
            if ov > .4 * w and ov / w > bv: bv = ov / w; best = c
        if best is None: C.append([*b, [i]])
        else: best[0] = min(best[0], b[0]); best[1] = min(best[1], b[1]); best[2] = max(best[2], b[2]); best[3] = max(best[3], b[3]); best[4].append(i)
    C.sort(key=lambda c: c[0] + c[2]); H = sorted((size(np.concatenate([S[i][:, 1] for i in c[4]]), c[2] - c[0], c[3] - c[1]) for c in C), reverse=True); k = (len(H) + 1) // 2; h = max(sum(H[:k]) / k, hh * .25, 12.) * wob
    pts = []; sid = []; cid = []; gap = []; right = None; n = 0
    for ci, c in enumerate(C):
        g = 0. if right is None else (c[0] - right) / h; right = c[2] if right is None else max(right, c[2])
        for i in c[4]:
            q = dense(S[i], h / 11)[:LONG]; pts.append(q); sid += [n] * len(q); cid += [ci] * len(q); gap += [g] * len(q); n += 1
    q = np.concatenate(pts); y = q[:, 1]; x = q[:, 0]
    if x.max() - x.min() > 2.5 * h:
        X = x - x.mean(); k = float(np.clip((X * (y - y.mean())).sum() / max((X * X).sum(), 1e-6), -.25, .25)); y = y - k * X
    y0 = (y.min() + y.max()) / 2; return np.stack([(x - x.min()) / h, (y - y0) / h, np.array(sid), np.array(cid), np.array(gap)], 1).astype(np.float32)


def job(a):
    seed, n, mix, hard, only = a; r = random.Random(seed); rng = np.random.default_rng(seed); o = []
    while len(o) < n:
        l = line(r, rng, mix, hard, only)
        if not l or not l[0]: continue
        q = prep(l[1], float(np.exp(r.gauss(0, .08))))
        if 2 * len(l[0]) <= len(q) <= NMAX: o.append((l[0], q))
    return o


def save(path, R):
    off = np.cumsum([0] + [len(q) for _, q in R]); np.savez(path, q=np.concatenate([q for _, q in R]).astype(np.float16), off=off, txt=np.array([t for t, _ in R]))


if __name__ == '__main__':
    out, total, seed0 = sys.argv[1], int(sys.argv[2]), int(sys.argv[3]); mix = [float(x) for x in sys.argv[4].split(':')]; load('train')
    with Pool(os.cpu_count()) as p: R = [x for l in p.imap_unordered(job, [(seed0 * 10 ** 6 + i, 100, mix, None, None) for i in range(total // 100)]) for x in l]
    save(out, R); print(len(R), 'lines', round(sum(len(q) for _, q in R) / len(R)), 'points each', [t for t, _ in R[:14]])
