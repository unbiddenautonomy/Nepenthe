"""The test: words by people nobody practised on, as they were written, and the last round's lines. Writes set3.json (strokes, for the page's reader) and p6/test.npz."""
import json, random, numpy as np, lines as L, cur
from gen5 import hand, shape
W, _ = cur.load('test'); R = random.Random(11); A = [o for v in W.values() for o in v]; R.shuffle(A); Z = 60 / 700; out = []
kind = lambda o: 'joined 5+' if o['most'] >= 5 else 'joined 2-4' if o['most'] > 1 else 'print'
for new in (True, False):
    for k in ('joined 5+', 'joined 2-4', 'print'):
        for o in [o for o in A if o['new'] == new and kind(o) == k][:400]: out.append({'g': f"{'new' if new else 'practised'} words, {k}", 't': o['t'].lower(), 'w': o['w'], 's': [(s * Z).round(1).tolist() for s in o['S']]})
for i, o in enumerate([o for o in A if o['new'] and kind(o) == 'joined 5+']):
    r = random.Random(i); rng = np.random.default_rng(i); out.append({'g': 'new words, joined 5+, mouse shake', 't': o['t'].lower(), 'w': o['w'], 's': [np.round(hand(q, r, rng, .8) * Z).tolist() for q in shape(o['S'], r, rng, .5)]})
for i, o in enumerate([o for o in A if o['new'] and kind(o) == 'joined 5+']):
    r = random.Random(900 + i); rng = np.random.default_rng(900 + i); out.append({'g': 'new words, joined 5+, drawn like a mouse', 't': o['t'].lower(), 'w': o['w'], 's': [(hand(q, r, rng, .5) * Z).round(1).tolist() for q in L.mouse(shape(o['S'], r, rng, .5), r, rng)]})
for x in json.load(open('set2.json')): out.append({'g': x['g'], 't': x['t'], 'w': '', 's': x['s']})
import fonts, os
L.G['S'] = L.pens(); WD = sorted(cur.new_words()) + [w for w in json.load(open(L.HW + 'fontpk/node_modules/wordlist-english/english-words-20.json')) if w.isalpha() and w.islower() and 3 <= len(w) <= 9]
ODD = 'kafka huxley potsdam priya arjun olivia tobias mumbai lisbon nairobi brugge zorvex brimlo klivern murnaz vundrik rizbil wimmel tarvok blizkov plonkit drizmar flipflop luxe vikram marisol bjork zuri kelvin brunei'.split()
def font(g, words, n, seed):
    for i in range(n):
        r = random.Random(seed + i); rng = np.random.default_rng(seed + i); w = words[i // 3 % 40] if i < 120 and words is WD else r.choice(words)
        while i % 3 == 0 and 'b' in w: w = r.choice(words)                     # the first font's b is one that nobody would read
        t, S = L.script(w.capitalize() if r.random() < .15 else w, r, rng, .5, fonts.HELD[i % 3]); S = L.mouse(shape(S, r, rng, .4), r, rng); sl = r.gauss(.02, .15); S = [hand(q, r, rng, .7) for q in S]
        out.append({'g': g, 't': t.lower(), 'w': '', 'f': fonts.HELD[i % 3], 's': [np.round(np.stack([q[:, 0] - sl * q[:, 1], q[:, 1]], 1) * .085).tolist() for q in S]})
font('held-back fonts, drawn like a mouse', WD, 360, 5000); font('held-back fonts, names and made-up words', ODD, 120, 7000)
json.dump(out, open('set3.json', 'w')); L.save('p6/test.npz', [(x['t'], L.prep(x['s'])) for x in out]); json.dump([x['g'] for x in out], open('p6/test.json', 'w'))
import collections; print(collections.Counter(x['g'] for x in out)); print('longest', max(len(L.prep(x['s'])) for x in out))
