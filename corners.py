"""How many steps of a line turn sharply, kind by kind. The planning thread measured 22.5% in real mouse lines and 15.8% in pen writing."""
import sys, random, numpy as np, lines as L
from gen5 import dense, steady
def stat(S):
    S = [np.asarray(s, np.float32)[:, :2] for s in S if len(s) > 1]
    if not S: return None
    small = np.ptp(np.concatenate(S)[:, 1]) < 400; y = np.concatenate([dense(s, 1. if small else 8.)[:, 1] for s in S]); q = np.quantile(y, [0, .2, .8, 1]); band = max(q[2] - q[1], 1e-3); T = []
    for s in S:
        p = dense(steady(s) if small else s, band * 3 / 11)
        if len(p) < 3: continue
        v = np.diff(p, axis=0); a = np.arctan2(v[:, 1], v[:, 0]); T += list(np.abs((np.diff(a) + np.pi) % (2 * np.pi) - np.pi) * 180 / np.pi)
    T = np.array(T); return (T > 50).sum(), (T < 6).sum(), len(T)
if __name__ == '__main__':
    L.load('train')
    for m in (0., 1.):
        L.MOUSE = m
        for kind in ('real', 'made', 'linked', 'script'):
            r = random.Random(5); rng = np.random.default_rng(5); R = []
            while len(R) < 250:
                l = L.line(r, rng, (1,) * 6, None, kind)
                if l: R.append(stat(l[1]))
            a, b, n = np.array([x for x in R if x]).sum(0); print('mouse' if m else 'pen  ', kind.ljust(7), 'sharp %.1f%%' % (100 * a / n), 'straight %.1f%%' % (100 * b / n), flush=True)
