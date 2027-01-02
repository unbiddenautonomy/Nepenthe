# Joined-up writing: the word collection with its joins put back, test words and test people set aside,
# and new joined words made from real pieces of one person's writing.
import json, re, random, collections
import numpy as np
P = '/home/user/hw/ps/'
LIFT = 0.021          # points further apart in time than this were separated by a pen lift
MOVED = ('plc_floris', 'plc_noortje')   # two people who join most of their words: test only from now on


def new_words():
    """40 of the 210 words that are never practised in any form"""
    j = json.load(open(P + 'words_plucoll.json'))['words']
    ws = sorted({x['text'].lower() for x in j if re.fullmatch('[A-Za-z]{2,14}', x['text'])})
    return set(random.Random(2027).sample(ws, 40))


def is_test(x):
    return x['split'] != 'train' or x['writer'] in MOVED


def sample(x, p, s, tt, c):
    """one written word: strokes as the pen made them, the stored pieces, and where every letter lies"""
    n = len(p); t = x['text']
    lift = np.flatnonzero(np.diff(tt) > LIFT) + 1
    R = np.split(np.arange(n), lift)                     # the real strokes, in the order they were drawn
    cutp = np.flatnonzero(np.diff(s)) + 1
    body = {}; extra = []; L = []
    for ri, idx in enumerate(R):
        ks = list(dict.fromkeys(c[idx].tolist()))
        if all(k in body for k in ks): extra.append(ri); continue      # a dot, a cross, a second stroke of a letter
        for k in ks:
            if k in body: continue
            m = idx[c[idx] == k]
            if len(m) < 2 or (np.diff(m) != 1).any(): return None
            body[k] = (ri, int(m[0] - idx[0]), int(m[-1] - idx[0]) + 1)
    if sorted(body) != list(range(len(t))): return None
    L = [body[k] for k in range(len(t))]
    S = [p[idx] for idx in R]
    box = [(S[ri][a:b, 0].min(), S[ri][a:b, 0].max()) for ri, a, b in L]
    home = {}
    for ri in extra:                                     # an extra stroke belongs to the letter it sits over
        q = S[ri]; x0, x1 = q[:, 0].min() - 30, q[:, 0].max() + 30; mid = (x0 + x1) / 2
        ov = [min(x1, b1) - max(x0, b0) for b0, b1 in box]
        k = int(np.argmax(ov)) if max(ov) > 0 else int(np.argmin([abs((b0 + b1) / 2 - mid) for b0, b1 in box]))
        home[ri] = k
    most = max(len({k for k in range(len(t)) if L[k][0] == ri}) for ri in range(len(R)))
    return dict(t=t, S=S, cut=[q for q in np.split(p, cutp) if len(q)], L=L, home=home, most=most, style=x['style'], w=x['writer'])


def load(part):
    """{person: [word]} for practice ('train') or for the test ('test')"""
    d = np.load(P + 'words_plucoll.npz'); j = json.load(open(P + 'words_plucoll.json'))['words']
    pts, sid, tm, cop = d['pts'], d['stroke_ids'], d['t'], d['char_of_point']; new = new_words(); W = collections.defaultdict(list); bad = 0
    for i, x in enumerate(j):
        t = x['text']
        if not re.fullmatch('[A-Za-z]{2,14}', t) or is_test(x) != (part == 'test'): continue
        if part != 'test' and t.lower() in new: continue
        n = x['n_points']; o = sample(x, pts[i, :n].astype(np.float32), sid[i, :n], tm[i, :n], cop[i, :n])
        if o is None: bad += 1; continue
        o['new'] = t.lower() in new; W[x['writer']].append(o)
    return dict(W), bad


def piece(o, a, b):
    """letters a..b of a written word, cut out of its strokes: (strokes, first is open to the left, last is open to the right)"""
    S = []; L = o['L']
    for ri, q in enumerate(o['S']):
        if ri in o['home']:
            if a <= o['home'][ri] <= b: S.append([q.copy(), False])
            continue
        ks = [k for k in range(a, b + 1) if L[k][0] == ri]
        if ks: S.append([q[L[ks[0]][1]:L[ks[-1]][2]].copy(), True])
    jb = a > 0 and L[a - 1][0] == L[a][0]; ja = b < len(L) - 1 and L[b + 1][0] == L[b][0]
    return S, jb, ja


def index(words):
    """where every run of one to four letters can be found in one person's writing"""
    ix = collections.defaultdict(list)
    for i, o in enumerate(words):
        t = o['t'].lower()
        for n in (1, 2, 3, 4):
            for a in range(len(t) - n + 1): ix[t[a:a + n]].append((i, a))
    return ix


def seam(A, B):
    """how badly the end of one piece meets the start of the next: height apart, and the turn between them"""
    a = A[-1] - A[max(0, len(A) - 4)]; b = B[min(3, len(B) - 1)] - B[0]
    na, nb = np.hypot(*a), np.hypot(*b)
    turn = 1 - float(a @ b) / (na * nb) if na > 1 and nb > 1 else 1.
    return abs(float(B[0, 1] - A[-1, 1])) / 90 + turn


def stitch(words, ix, r, text=None, join=.92):
    """a new joined word from pieces of real ones: (text, strokes). With no text, pieces are drawn at random."""
    parts = []
    if text is None:
        want = r.choice((2, 3, 3, 4, 4, 5, 5, 6, 7, 8, 9)); got = 0
        while got < want:
            n = min(r.choice((1, 1, 2, 2, 2, 3, 3, 4)), want - got); parts.append(n); got += n
    else:
        i = 0
        while i < len(text):
            ns = [n for n in (4, 3, 2, 1) if text[i:i + n] in ix and len(text[i:i + n]) == n]
            if not ns: return None
            n = ns[0] if r.random() < .6 else r.choice(ns); parts.append(text[i:i + n]); i += n
    out = []; late = []; cur = None; open_ = False; right = None; got = ''
    for pt in parts:
        cands = []
        for _ in range(6):
            if isinstance(pt, int):
                o = r.choice(words)
                if len(o['t']) < pt: continue
                a = r.randrange(len(o['t']) - pt + 1); cands.append((o, a, a + pt - 1))
            else:
                i, a = r.choice(ix[pt]); cands.append((words[i], a, a + len(pt) - 1))
        if not cands: return None
        cands = [(c, piece(*c)) for c in cands]
        if cur is not None and open_:
            mine = [(seam(cur, F[0][0][0]), k) for k, (c, F) in enumerate(cands) if F[1] and F[0] and F[0][0][1]]
            k = min(mine)[1] if mine and r.random() < join else None
        else: k = None
        if k is not None:                                 # the pen stays down: the new piece starts where the last one ended
            (o, a, b), (S, jb, ja) = cands[k]; q = S[0][0]
            step = cur[-1] - cur[-2] if len(cur) > 1 else np.array([20., 0.], np.float32)
            d = cur[-1] + step * .6 - q[0]; dy = float(d[1]); d[1] = 0
            S = [[s + d, f] for s, f in S]; q = S[0][0]
            na, nb = min(10, len(cur) // 2), min(10, len(q) // 2)
            if na: cur[-na:, 1] -= dy / 2 * np.linspace(0, 1, na + 1)[1:]
            if nb: q[:nb, 1] += dy / 2 * np.linspace(1, 0, nb + 1)[:-1]
            if nb < 1: q[:, 1] += dy / 2
            cur = np.concatenate([cur, q]); rest = S[1:]
        else:                                             # the pen lifts: the new piece stands to the right
            c, (S, jb, ja) = r.choice(cands); (o, a, b) = c
            if cur is not None: out.append(cur); out += late; late = []; cur = None
            lo = min(s[:, 0].min() for s, f in S if f); d = np.array([0. if right is None else right + r.uniform(-40, 150) - lo, 0.], np.float32)
            S = [[s + d, f] for s, f in S]; rest = S
        for s, f in rest:
            if f:
                if cur is not None: out.append(cur); out += late; late = []
                cur = s
            elif r.random() < .9: late.append(s)
        open_ = ja; got += o['t'][a:b + 1]
        right = max([s[:, 0].max() for s in out + [cur]]) if cur is not None else right
    if cur is not None: out.append(cur); out += late
    return got, out
