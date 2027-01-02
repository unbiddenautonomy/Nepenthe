"""
Trains the model behind "Ask the band" and packs it for the page.

    python train.py --base <folder with model.safetensors and vocab.txt of google/bert_uncased_L-2_H-128_A-2>
    python train.py --base <the same> --final        the score that counts, once at the end

It starts from the smallest BERT that Google made (Apache 2.0), which already knows how English words go together, cut
down here to its 8,000 commonest pieces of words. Every fader, voice and action then has a question of its own to ask
the sentence, and all of it learns together from the requests that phrases.py puts together. Each question also learns
which words to look at, so that the page can show what every move hangs on without reading the request again.
"""
import argparse, json, math, os, random, re, struct, time
import numpy as np, torch, torch.nn as nn, torch.nn.functional as F
from phrases import ACTIONS, DIAL_WAYS, DIALS, ROLL_WAYS, ROLLS, SIZES, SOUND_WAYS, SOUNDS, TARGETS, VOICE_WAYS, VOICES, request

HERE = os.path.dirname(os.path.abspath(__file__))
LONGEST, COMMONEST, BATCH = 40, 8000, 256
WAYS = {**{t: DIAL_WAYS for t in DIALS}, **{t: VOICE_WAYS for t in VOICES}, **{t: SOUND_WAYS for t in SOUNDS}, **{t: ROLL_WAYS for t in ROLLS}, **{t: ['none', 'do'] for t in ACTIONS}}
KINDS = [len(DIALS), len(VOICES), len(SOUNDS), len(ROLLS), len(ACTIONS)]


def words(text):
    """Must stay the same as `wordsOf` in ask/moves.ts."""
    return re.findall(r'\d+|[a-z]+|[^\sa-z\d]', re.sub(r"['’`]", '', text.lower()))


class Base:
    """What the ready-made model brings: its numbers, and the pieces of words it knows."""
    def __init__(self, folder):
        raw = open(f'{folder}/model.safetensors', 'rb').read(); n = struct.unpack('<Q', raw[:8])[0]; self.tables = {}
        for name, at in json.loads(raw[8:8 + n]).items():
            if name != '__metadata__' and at['dtype'] == 'F32':
                a, b = at['data_offsets']; name = name.removeprefix('bert.').replace('LayerNorm.gamma', 'LayerNorm.weight').replace('LayerNorm.beta', 'LayerNorm.bias')
                self.tables[name] = torch.from_numpy(np.frombuffer(raw[8 + n + a:8 + n + b], dtype=np.float32).reshape(at['shape']).copy())
        vocab = open(f'{folder}/vocab.txt').read().split('\n'); at = {p: i for i, p in enumerate(vocab)}
        # The list runs from the commonest piece to the rarest. Every number is read as the same one.
        kept = [(p, i) for i, p in enumerate(vocab) if re.fullmatch(r'(##)?[a-z]+|[^\sa-z\d]', p) and p.isascii() and p != '#'][:COMMONEST]
        self.pieces = ['[PAD]', '[CLS]', '[SEP]', '[UNK]', '#'] + [p for p, _ in kept]; self.rows = [at['[PAD]'], at['[CLS]'], at['[SEP]'], at['[UNK]'], at['100']] + [i for _, i in kept]
        self.at = {p: i for i, p in enumerate(self.pieces)}; self.known = {}
    def cut(self, word):
        """The longest known piece first. Must stay the same as `cut` in ask/read.ts."""
        if word[0].isdigit(): return [4]
        out, i = [], 0
        while i < len(word):
            j = len(word)
            while j > i and ('##' if i else '') + word[i:j] not in self.at: j -= 1
            if j == i: return out or [3]
            out.append(self.at[('##' if i else '') + word[i:j]]); i = j
        return out
    def row(self, text, marks={}):
        """The pieces of a request, and for each marked stretch of it the first and the last piece it takes in."""
        r, kept, at, ends = [1], [i for i, c in enumerate(text) if c not in "'’`"], {}, []
        for found in re.finditer(r'\d+|[a-z]+|[^\sa-z\d]', ''.join(text[i] for i in kept).lower()):
            word, first = found.group(), len(r)
            if word not in self.known: self.known[word] = self.cut(word)
            r += self.known[word]; ends.append((kept[found.start()], kept[found.end() - 1], first, len(r) - 1))
        for target, (start, stop) in marks.items():
            inside = [(a, b) for s, e, a, b in ends if s < stop and e >= start and b < LONGEST - 1]
            if inside: at[target] = (inside[0][0], inside[-1][1])
        r = r[:LONGEST - 1] + [2]; r += [0] * (LONGEST - len(r)); return (r, at) if marks else r
    def linear(self, name):
        x = self.tables[name + '.weight']; l = nn.Linear(x.shape[1], x.shape[0]); l.weight.data, l.bias.data = x.clone(), self.tables[name + '.bias'].clone(); return l
    def norm(self, name):
        x = self.tables[name + '.weight']; l = nn.LayerNorm(len(x), eps=1e-12); l.weight.data, l.bias.data = x.clone(), self.tables[name + '.bias'].clone(); return l


class Look(nn.Module):
    """One layer, in which every piece looks at every other."""
    def __init__(self, base, i):
        super().__init__(); p = f'encoder.layer.{i}.'
        self.q, self.k, self.v, self.o, self.n1 = base.linear(p + 'attention.self.query'), base.linear(p + 'attention.self.key'), base.linear(p + 'attention.self.value'), base.linear(p + 'attention.output.dense'), base.norm(p + 'attention.output.LayerNorm')
        self.up, self.down, self.n2, self.drop = base.linear(p + 'intermediate.dense'), base.linear(p + 'output.dense'), base.norm(p + 'output.LayerNorm'), nn.Dropout(0.1)
    def forward(self, x, seen):
        b, t, wide = x.shape; split = lambda l: l(x).view(b, t, wide // 64, 64).transpose(1, 2)
        a = F.scaled_dot_product_attention(split(self.q), split(self.k), split(self.v), attn_mask=seen).transpose(1, 2).reshape(b, t, wide)
        x = self.n1(x + self.drop(self.o(a))); return self.n2(x + self.drop(self.down(F.gelu(self.up(x)))))


class Reader(nn.Module):
    def __init__(self, base):
        super().__init__(); table = base.tables['embeddings.word_embeddings.weight'][base.rows]; self.wide = wide = table.shape[1]
        self.words = nn.Embedding.from_pretrained(table.clone(), freeze=False); self.place = nn.Parameter(base.tables['embeddings.position_embeddings.weight'][:LONGEST] + base.tables['embeddings.token_type_embeddings.weight'][0])
        self.n, self.drop = base.norm('embeddings.LayerNorm'), nn.Dropout(0.1)
        self.layers = nn.ModuleList(Look(base, i) for i in range(sum(n.endswith('intermediate.dense.weight') for n in base.tables)))
        self.questions, self.key, self.value = nn.Parameter(torch.randn(len(TARGETS) + 1, wide) * 0.1), nn.Linear(wide, wide), nn.Linear(wide, wide)
        own = lambda which, ways: nn.Parameter(torch.zeros(len(which), wide + 1, len(ways)))
        self.dials, self.voices, self.sounds, self.rolls, self.actions = own(DIALS, DIAL_WAYS), nn.Linear(wide, len(VOICE_WAYS)), own(SOUNDS, SOUND_WAYS), nn.Linear(wide, len(ROLL_WAYS)), own(ACTIONS, ['none', 'do'])
        self.sizes, self.outside = nn.Linear(wide, len(SIZES)), nn.Linear(wide, 1)
    def forward(self, rows):
        x, seen = self.drop(self.n(self.words(rows) + self.place[:rows.shape[1]])), (rows > 0)[:, None]
        for layer in self.layers: x = layer(x, seen[:, None])
        near = (self.questions @ self.key(x).transpose(-1, -2)) / math.sqrt(self.wide)
        near = near.masked_fill(~seen, -1e9).softmax(-1); v = near @ self.value(x); one = torch.cat([v, torch.ones_like(v[..., :1])], -1)
        (dials, _, sounds, _, actions, _), (_, voices, _, rolls, _, last) = one.split([*KINDS, 1], 1), v.split([*KINDS, 1], 1); weigh = lambda x, by: torch.einsum('btw,twc->btc', x, by)
        return [weigh(dials, self.dials), self.voices(voices), weigh(sounds, self.sounds), self.rolls(rolls), weigh(actions, self.actions)], self.sizes(v[:, :-1]), self.outside(last)[:, 0, 0], near[:, :-1]


def plain(text): return ' '.join(re.findall(r'[a-z\d]+', re.sub("['’]", '', text.lower())))
def read_requests(name):
    lines = [l.rstrip('\n').split(' | ') for l in open(f'{HERE}/../data/{name}.txt') if l.strip() and not l.startswith('#')]
    return [(text, [frozenset(a.split()) for a in right.split(' / ')]) for text, right in lines]


SHORT = {'down': '-', 'up': '+', 'off': '0', 'on': '1', 'only': '!', 'to': '=', 'do': '', 'keep': '*', 'other': ':other'}
NAMED = {'bassSound': ['round', 'gliding', 'rolling'], 'chordsSound': ['piano', 'saws', 'reeds'], 'tuneSound': ['voice', 'square', 'pluck']}
def written(target, way): return target + (':' + NAMED[target][SOUND_WAYS.index(way) - 1] if way in SOUND_WAYS[1:4] else SHORT[way])
def fits(got, wanted):
    """Whether an answer is one of the right ones. A move written with ~ may be there or not, and `scene` only says how to show the others."""
    got = got - {'scene'}; must = {m for m in wanted if m[0] != '~'} - {'?'}; may = {m[1:] for m in wanted if m[0] == '~'} | must
    return got == must if may == must else must <= got <= may and len(got) > 0
def score(model, base, tests, show=False, sure=0.5):
    """The share of requests answered with the right moves. The tempo's number is left out here, and counted by scripts/ask.ts."""
    model.eval()
    with torch.no_grad(): kinds, _, _, _ = model(torch.tensor([base.row(t) for t, _ in tests]))
    right = 0
    for i, (text, wanted) in enumerate(tests):
        found = [(t, WAYS[t][int(p[1:].argmax()) + 1], float(p[1:].max())) for t, p in zip(TARGETS, [p for k in kinds for p in k[i].softmax(-1)])]
        moves = {t: way for t, way, p in found if p > sure}; others = [t for t, way in moves.items() if way != 'keep']
        # A part that is kept says something only beside one that changes, or on its own.
        if others and not any(t in ROLLS for t in others): moves = {t: way for t, way in moves.items() if way != 'keep'}
        got = {written(t, way) for t, way in moves.items()}; ok = any(fits(got, {re.sub(r'=\d+', '=', m) for m in a}) for a in wanted); right += ok
        if show and not ok: print(f'   {text:60s} {" ".join(sorted(got)) or "?":28s} wanted {" / ".join(" ".join(sorted(a)) for a in wanted)}')
    return right / len(tests)


def pack(model, base, path):
    """One byte a number, with a scale for each row. `ask/read.ts` reads it."""
    tables, body = [], b''
    for name, x in model.state_dict().items():
        x = np.asarray(x.permute(0, 2, 1) if name in ('dials', 'sounds', 'actions') else x, np.float32); rows = x.reshape(-1, x.shape[-1]); scale = np.abs(rows).max(1) / 127; scale[scale == 0] = 1
        tables.append([name, list(x.shape)]); body += scale.astype('<f4').tobytes() + np.round(rows / scale[:, None]).astype(np.int8).tobytes()
    head = json.dumps({'wide': model.wide, 'heads': model.wide // 64, 'layers': len(model.layers), 'longest': LONGEST, 'pieces': ' '.join(base.pieces), 'tables': tables}, separators=(',', ':'))
    os.makedirs(os.path.dirname(path), exist_ok=True); open(path, 'wb').write(head.encode() + b'\n' + body); return os.path.getsize(path)


def main():
    a = argparse.ArgumentParser(); a.add_argument('--base', required=True); a.add_argument('--many', type=int, default=120000); a.add_argument('--rounds', type=int, default=16); a.add_argument('--seed', type=int, default=1); a.add_argument('--final', action='store_true'); a.add_argument('--out', default=f'{HERE}/../model/band.bin')
    o = a.parse_args(); torch.manual_seed(o.seed); rng = random.Random(o.seed); began = time.time()
    base = Base(o.base); model = Reader(base); tuning, held = read_requests('tuning'), read_requests('held-back')
    # Nothing that is in a test may be learnt from.
    kept_out, dropped = {plain(t) for t, _ in tuning + held} | {plain(l) for l in open(f'{HERE}/../data/unrelated.txt')}, 0
    print(f'{sum(p.numel() for p in model.parameters())} numbers')
    ours = [p for n, p in model.named_parameters() if n.split('.')[0] in ('questions', 'key', 'value', 'dials', 'voices', 'sounds', 'rolls', 'actions', 'sizes', 'outside')]; theirs = [p for p in model.parameters() if not any(p is q for q in ours)]
    opt = torch.optim.AdamW([{'params': theirs}, {'params': ours}], weight_decay=0.01); plan = torch.optim.lr_scheduler.OneCycleLR(opt, [5e-4, 3e-3], total_steps=o.rounds * (o.many // BATCH) + 1, pct_start=0.1)
    for round_ in range(o.rounds):
        # Every round has new requests.
        rows, labels, sizes, outs, spans, total = [], [], [], [], [], 0
        while len(rows) < o.many:
            text, moves, outside, marks = request(rng)
            if plain(text) in kept_out: dropped += 1; continue
            row, at = base.row(text, marks) if marks else (base.row(text), {}); rows.append(row); outs.append(float(outside)); spans.append([at.get(t, (1, 0)) for t in TARGETS])
            labels.append([WAYS[t].index(moves[t][0]) if t in moves else 0 for t in TARGETS]); sizes.append([SIZES.index(moves[t][1]) if t in moves else -1 for t in TARGETS])
        rows, labels, sizes, outs, spans = torch.tensor(rows), torch.tensor(labels, dtype=torch.int8), torch.tensor(sizes, dtype=torch.int8), torch.tensor(outs), torch.tensor(spans, dtype=torch.int8)
        # Ones of about the same length go together, which wastes less work.
        packs = list(torch.argsort((rows > 0).sum(1) + torch.rand(len(rows)) * 2).split(BATCH))[:len(rows) // BATCH]; rng.shuffle(packs); model.train()
        for i in packs:
            r = rows[i]; kinds, size, out, near = model(r[:, :int((r > 0).sum(1).max())]); ys = labels[i].long().split(KINDS, 1); at = torch.arange(near.shape[-1]); first, last = spans[i, :, :1], spans[i, :, 1:]
            # How much of each look falls on the words that carry the move.
            marked = last[..., 0] >= first[..., 0]; looks = -((near * ((at >= first) & (at <= last))).sum(-1)[marked] + 1e-6).log().mean()
            # A little doubt in every answer keeps the model from being sure of everything.
            loss = sum(k * F.cross_entropy(l.flatten(0, 1), t.flatten(), label_smoothing=0.01) for k, l, t in zip(KINDS, kinds, ys)) + 0.3 * F.cross_entropy(size.flatten(0, 1), sizes[i].flatten().long(), ignore_index=-1) + 0.2 * looks + F.binary_cross_entropy_with_logits(out, outs[i])
            opt.zero_grad(); loss.backward(); nn.utils.clip_grad_norm_(model.parameters(), 1.0); opt.step(); plan.step(); total += loss.item()
        print(f'round {round_ + 1}: loss {total / len(packs):.3f}, tuning requests right {score(model, base, tuning):.1%}, {time.time() - began:.0f} s', flush=True)
        pack(model, base, o.out)
    print(f'{dropped} requests left out because they are in a test. {pack(model, base, o.out)} bytes.')
    score(model, base, tuning, show=True)
    if o.final: print(f'HELD BACK: {score(model, base, held, show=True):.1%}')


if __name__ == '__main__': main()
