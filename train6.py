"""usage: train6.py name mix steps D H [chunk] [start.pt]. New lines are made all the way through, so no line is seen twice."""
import sys, os, time, json, copy, collections, numpy as np, torch, torch.nn.functional as F
from multiprocessing import Pool
import lines as L
from net6 import Net, feats
OUT = '0123456789abcdefghijklmnopqrstuvwxyz '; TW = str.maketrans('01i', 'oll')
def dist(a, b):
    d = list(range(len(b) + 1))
    for i, x in enumerate(a, 1):
        p, d[0] = d[0], i
        for j, y in enumerate(b, 1): p, d[j] = d[j], min(d[j] + 1, d[j - 1] + 1, p + (x != y))
    return d[-1]
def pad(Q):
    n = torch.tensor([len(q) for q in Q]); X = torch.zeros(len(Q), int(n.max()), 5)
    for k, q in enumerate(Q): X[k, :len(q)] = torch.from_numpy(np.asarray(q, np.float32))
    return X, n
def greedy(lg, T):
    o = []
    for a, t in zip(lg.argmax(2).tolist(), T.tolist()):
        s = ''; l = 0
        for c in a[:t]:
            if c and c != l: s += OUT[c - 1]
            l = c
        o.append(s.strip())
    return o
def groups(Q, budget, most):
    """lines of about the same length together, and fewer of them when they are long"""
    ix = np.argsort([len(q) for q, _ in Q]); b = []; n = 0
    for i in ix[::-1]:
        if b and ((len(b) + 1) * n > budget or len(b) == most): yield b; b = []
        if not b: n = len(Q[i][0])
        b.append(i)
    if b: yield b
def test(net):
    d = np.load('p6/test.npz'); g = json.load(open('p6/test.json')); off, q = d['off'], d['q']; Q = [(q[off[i]:off[i + 1]], str(t)) for i, t in enumerate(d['txt'])]; S = collections.OrderedDict((k, [0, 0, 0, 0]) for k in dict.fromkeys(g)); net.eval()
    with torch.no_grad():
        for b in groups(Q, 20000, 64):
            X, n = pad([Q[i][0] for i in b]); f, _ = feats(X, n)
            for i, r in zip(b, greedy(*net(f, n))): t = Q[i][1].translate(TW); r = r.translate(TW); s = S[g[i]]; s[0] += dist(r, t); s[1] += len(t); s[2] += r == t; s[3] += 1
    net.train(); return {k: (round(100 * a / b, 1), round(100 * c / n)) for k, (a, b, c, n) in S.items()}
if __name__ == '__main__':
    name, mix, steps, D, H = sys.argv[1], [float(x) for x in sys.argv[2].split(':')], int(sys.argv[3]), int(sys.argv[4]), int(sys.argv[5]); chunk = int(sys.argv[6]) if len(sys.argv) > 6 else 60000
    L.load('train'); pool = Pool(os.cpu_count()); torch.set_num_threads(os.cpu_count()); seed = int.from_bytes(name.encode()[:3], 'big') % 9000 * 10 ** 5; torch.manual_seed(1)
    net = Net(D, H); ema = None; best = None
    if len(sys.argv) > 7: net.load_state_dict(torch.load(sys.argv[7]))
    opt = torch.optim.AdamW(net.parameters(), 2.5e-3, weight_decay=1e-4); top = 2.5e-3 if len(sys.argv) < 8 else 1.2e-3; limit = float(os.environ.get('LIMIT', 1e9))   # seconds: on a slow machine the steps are fewer, and the last part is still slow and careful
    def rate(p): return top * (.04 + .96 * (1 - np.cos(np.pi * p / .1)) / 2) if p < .1 else top * (.0007 + .9993 * (1 + np.cos(np.pi * (p - .1) / .9)) / 2)
    print(name, sum(p.numel() for p in net.parameters()), 'numbers', flush=True); t0 = time.time(); al = 0; st = 0; rng = np.random.default_rng(seed); made = 0
    make = lambda k: pool.map_async(L.job, [(seed + k * 10 ** 4 + i, 100, mix, None, None) for i in range(chunk // 100)]); nxt = make(0)
    done = lambda: max(st / steps, (time.time() - t0) / limit)
    while done() < 1:
        Q = [(q, t) for l in nxt.get() for t, q in l]; made += 1; nxt = make(made)
        bs = list(groups(Q, 16000, 64)); rng.shuffle(bs)
        for b in bs:
            for g in opt.param_groups: g['lr'] = rate(min(1, done()))
            X, n = pad([Q[i][0] for i in b]); tx = [Q[i][1] for i in b]; f, _ = feats(X, n); lg, T = net(f, n); y = torch.tensor([OUT.index(c) + 1 for t in tx for c in t])
            loss = F.ctc_loss(lg.log_softmax(2).transpose(0, 1), y, T, torch.tensor([len(t) for t in tx]), zero_infinity=True); opt.zero_grad(); loss.backward(); torch.nn.utils.clip_grad_norm_(net.parameters(), 2.); opt.step(); st += 1; al = al * .98 + loss.item() * .02 if al else loss.item()
            with torch.no_grad():
                if ema is None: ema = copy.deepcopy(net)
                k = min(.998, st / (st + 50))
                for a, c in zip(ema.parameters(), net.parameters()): a.lerp_(c, 1 - k)
            if st % 100 == 0: print(st, round(al, 3), round(time.time() - t0), flush=True)
            if st % 1000 == 0 or done() >= 1: print('  test', json.dumps(test(ema)), flush=True); torch.save(ema.state_dict(), f'p6/{name}.pt')
            if done() >= 1: break
    pool.terminate()
