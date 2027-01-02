"""No test word and no test person is ever practised on. Draws practice lines exactly as the training does and looks."""
import json, re, random, collections, numpy as np, lines as L, cur, gen5 as g5
new = cur.new_words(); assert len(new) == 40
Wt, _ = cur.load('test'); Ct = g5.chars('test'); people = set(Wt) | set(Ct)
L.load('train'); W, C = L.G['W'], L.G['C']
print('practice: ', len(W), 'people who wrote words,', len(C), 'who wrote letters; test:', len(Wt), 'and', len(Ct))
assert not set(W) & people, set(W) & people
both = set(C) & people; print('people in both sets of letters:', both); assert not both
assert not {o['t'].lower() for v in W.values() for o in v} & new
t = collections.Counter()
for s in range(6):
    for x in L.job((9000 + s, 1500, (2, 2, 1, 4, 1, 1), None, None)): t[x[0]] += 1
bad = [k for k in t if set(re.split('[^a-z]+', k)) & new]; print(sum(t.values()), 'lines drawn,', len(t), 'different; with a set-aside word:', len(bad), bad[:5]); assert not bad
# the test lines themselves come from test people only
T = json.load(open('set3.json')); assert all(x['w'] in people for x in T if x['w']); print('ok')
