"""One training run: rows in, a weights file out.

One network, trained by one of three rules. What the table is and how the policy sees it come from spec.json, which
the room's own code writes, so no number is typed twice. This never runs the table.

  python train/train.py --rows rows.bin --method flow --seed 0 --out flow.rsw
"""
import argparse, json, math, os, platform, struct, time
from pathlib import Path

import numpy as np
import torch
from torch import nn

# The big tables have a file of their own: ROBOT_SPEC=feast.json.
SPEC = json.loads((Path(__file__).parent / os.environ.get('ROBOT_SPEC', 'spec.json')).read_text())
SEEN, SEEN_FROM, OUTPUTS, INPUTS, TIMES, LEVELS = (SPEC[k] for k in ('seen', 'seen_from', 'outputs', 'inputs', 'times', 'levels'))
# Two of these are for one question alone, what a network should be asked to name: `direction` is flow matching that
# names the way to the finished plan, and `diffusion-plan` is diffusion that names the finished plan.
METHODS = ('flow', 'diffusion', 'regression', 'direction', 'diffusion-plan')


class Net(nn.Module):
    """Sums, products and a clamp at zero. `core/policy.ts` holds the same shape."""

    def __init__(self, hidden=SPEC['hidden'], blocks=SPEC['blocks']):
        super().__init__()
        self.layers = nn.ModuleList([nn.Linear(INPUTS, hidden)] + [nn.Linear(hidden, hidden) for _ in range(2 * blocks)] + [nn.Linear(hidden, OUTPUTS)])

    def forward(self, x):
        first, *middle, last = self.layers
        h = torch.relu(first(x))
        for a, b in zip(middle[::2], middle[1::2]):
            h = torch.relu(h + b(torch.relu(a(h))))
        return last(h)


def time_row(level):
    """A time on the scale of 0 to 100 as 16 numbers: eight sines and eight cosines, from quick to slow."""
    slow = torch.exp(-math.log(10000) * torch.arange(TIMES // 2) / (TIMES // 2 - 1))
    a = level[:, None] * slow
    return torch.cat([torch.sin(a), torch.cos(a)], 1)


def kept_signal():
    """Diffusion Policy's schedule: how much of the plan is left at each of the 100 levels, falling as a squared cosine."""
    share = lambda t: math.cos((t + 0.008) / 1.008 * math.pi / 2) ** 2
    kept, out = 1.0, []
    for i in range(LEVELS):
        kept *= 1 - min(1 - share((i + 1) / LEVELS) / share(i / LEVELS), 0.999)
        out.append(kept)
    return torch.tensor(out, dtype=torch.float32)


def read_rows(files):
    """One file of rows, or several with commas between them."""
    heads, parts = zip(*(read_file(file) for file in files.split(',')))
    demos = {k: sum(h['demos'][k] for h in heads) for k in heads[0]['demos']}
    return {**heads[0], 'name': '+'.join(h['name'] for h in heads), 'demos': demos}, *(torch.cat(p) if len(p) > 1 else p[0] for p in zip(*parts))


def read_file(file):
    raw = np.memmap(file, 'u1', 'c') if Path(file).stat().st_size > 1 << 28 else Path(file).read_bytes()
    size = struct.unpack('<I', bytes(raw[:4]))[0]
    head = json.loads(bytes(raw[4:4 + size]))
    if head['spec'] != SPEC['spec']:
        raise SystemExit('These rows were made under other rules. Write spec.json and the rows again.')
    rows = np.frombuffer(raw, '<f4', offset=4 + size + -size % 4).reshape(-1, head['seen'] + head['writes'] + 1)
    return head, (torch.tensor(rows[:, :SEEN]), torch.tensor(rows[:, SEEN:-1]), torch.tensor(rows[:, -1]))


def input_rows(plan, level, seen):
    """The network's row: the plan being refined, the time, what the policy sees, and zeros to fill it."""
    n = len(seen)
    return torch.cat([torch.zeros(n, OUTPUTS) if plan is None else plan, torch.zeros(n, TIMES) if level is None else time_row(level), seen,
                      torch.zeros(n, INPUTS - SEEN_FROM - SEEN)], 1)


def turned(seen, plans, draw):
    """The same rows on a table that is turned by quarters and perhaps mirrored, a different way for each row. Its things
    are symmetrical, so what was right before is right after. Rows are told as the fingertip faces, so turning changes
    only what they say of the table."""
    n = len(seen)
    angle, flip = torch.randint(0, 4, (n, 1), generator=draw) * math.pi / 2, torch.randint(0, 2, (n, 1), generator=draw) * 2.0 - 1
    c, s, seen, plans = torch.cos(angle), torch.sin(angle), seen.clone(), plans.clone()
    for rows, at in ((seen, SPEC['seen_pairs']), (seen, SPEC['seen_table_pairs']), (plans, range(0, OUTPUTS, 2))):
        rows[:, [i + 1 for i in at]] *= flip
    at = SPEC['seen_table_pairs']
    down = [i + 1 for i in at]
    x, y = seen[:, at], seen[:, down]
    seen[:, at], seen[:, down] = c * x - s * y, s * x + c * y
    seen[:, SPEC['seen_mirrored']] *= flip
    return seen, plans


def example(method, plan, seen, kept, draw, early=1.0):
    """One batch: the network's input, and what it should have written."""
    if method == 'regression':
        return input_rows(None, None, seen), plan
    noise = torch.randn(plan.shape, generator=draw)
    if method.startswith('diffusion'):
        level = torch.randint(0, LEVELS, (len(plan),), generator=draw)
        a = kept[level][:, None]
        return input_rows(a.sqrt() * plan + (1 - a).sqrt() * noise, level.float(), seen), noise if method == 'diffusion' else plan
    # Only the moments that the steps dial can ask for: eighths of the way.
    t = torch.randint(0, SPEC['finest'], (len(plan),), generator=draw) / SPEC['finest'] if early == 0 else torch.rand(len(plan), generator=draw) ** early
    mixed = (1 - t[:, None]) * noise + t[:, None] * plan
    return input_rows(mixed, 100 * t, seen), plan if method == 'flow' else plan - noise


def train(seen, plans, method, seed, steps, kinds=None, hidden=SPEC['hidden'], batch=256, rate=1e-3, decay=0.999, turn=True, early=1.0, muon=0.0, near=1.0, begin=None, say=print):
    torch.manual_seed(seed)
    draw, kept = torch.Generator().manual_seed(seed), kept_signal()
    net, best = Net(hidden), Net(hidden)
    if begin:
        net.load_state_dict(torch.load(begin))
    best.load_state_dict(net.state_dict())
    mine, kept_average = list(net.parameters()), list(best.parameters())
    square = [l.weight for l in net.layers[1:-1]] if muon else []
    opts = [torch.optim.AdamW([p for p in mine if not any(p is q for q in square)], rate, fused=True)] + ([torch.optim.Muon(square, muon, weight_decay=0.0)] if muon else [])
    rates = [torch.optim.lr_scheduler.OneCycleLR(o, o.param_groups[0]['lr'], total_steps=steps, pct_start=0.05, cycle_momentum=False) for o in opts]
    piles = [torch.arange(len(seen))] if kinds is None else [pile for k in kinds.unique() if len(pile := (kinds == k).nonzero()[:, 0])]
    # The first moves of a plan are carried out, and the later ones are planned again before their turn comes. So the first
    # four can count for more, the next four for half as much, and so on.
    counts = torch.tensor([max(1.0, near * 0.5 ** (j // 8)) for j in range(OUTPUTS)])
    counts /= counts.mean()
    total = 0.0
    for step in range(steps):
        i = torch.cat([pile[torch.randint(0, len(pile), (batch // len(piles) + (n < batch % len(piles)),), generator=draw)] for n, pile in enumerate(piles)])
        now, then = turned(seen[i], plans[i], draw) if turn else (seen[i], plans[i])
        x, want = example(method, then, now, kept, draw, early)
        loss = ((net(x) - want) ** 2 * counts).mean()
        for o in opts:
            o.zero_grad()
        loss.backward()
        for o in opts:
            o.step()
        for r in rates:
            r.step()
        with torch.no_grad():
            torch._foreach_lerp_(kept_average, mine, 1 - min(decay, (1 + step) / (10 + step)))
        total += loss.item() if step % 50 == 0 else 0
        if (step + 1) % 5000 == 0:
            say(f'  {method} {seed}: step {step + 1}, loss {total / 100:.5f}', flush=True)
            total = 0.0
    return best


def save(file, net, method, trained, full=False):
    """Writes the room's weights file. A layer's weights are whole numbers from -127 to 127, times one scale for each of its
    outputs, and its biases are 32-bit floats. `full` keeps every weight at 32 bits, to measure what the shrinking costs."""
    layers, body = [], b''
    for layer in net.layers:
        w, b = layer.weight.detach().numpy(), layer.bias.detach().numpy()
        scales = np.maximum(np.abs(w).max(1, keepdims=True) / 127, 1e-12).astype('<f4')
        layers.append({'in': w.shape[1], 'out': w.shape[0], 'bits': 32 if full else 8})
        body += w.astype('<f4').tobytes() if full else scales.tobytes() + np.clip(np.rint(w / scales), -127, 127).astype('i1').tobytes()
        body += b.astype('<f4').tobytes()
    if method == 'regression':
        times, sampler = torch.zeros(0, TIMES), torch.zeros(0)
    elif method.startswith('diffusion'):
        times, sampler = time_row(torch.arange(LEVELS).float()), kept_signal()
    else:
        times, sampler = time_row(100 * torch.arange(SPEC['finest']).float() / SPEC['finest']), torch.zeros(0)
    body += times.numpy().astype('<f4').tobytes() + sampler.numpy().astype('<f4').tobytes()
    head = json.dumps({'v': 2, 'spec': SPEC['spec'], 'method': method, 'inputs': INPUTS, 'hidden': net.layers[0].out_features, 'blocks': SPEC['blocks'],
                       'outputs': OUTPUTS, 'trained': trained, 'layers': layers, 'times': len(times), 'sampler': len(sampler)}, separators=(',', ':')).encode()
    head += b' ' * (-len(head) % 4)
    Path(file).write_bytes(b'RSW1' + struct.pack('<I', len(head)) + head + body)


def main():
    ask = argparse.ArgumentParser()
    ask.add_argument('--rows', required=True)
    ask.add_argument('--method', choices=METHODS, required=True)
    ask.add_argument('--seed', type=int, default=0)
    ask.add_argument('--steps', type=int, default=30000)
    ask.add_argument('--hidden', type=int, default=SPEC['hidden'])
    ask.add_argument('--early', type=float, default=1.0, help='how much more often the early, noisy times are drawn: 1 is evenly')
    ask.add_argument('--plain-draw', action='store_true', help='draw every row equally often, for comparing')
    ask.add_argument('--batch', type=int, default=256)
    ask.add_argument('--rate', type=float, default=1e-3)
    ask.add_argument('--muon', type=float, default=0.0)
    ask.add_argument('--near', type=float, default=1.0, help='how much more the first four moves of a plan count than the last')
    ask.add_argument('--threads', type=int, default=1)
    ask.add_argument('--out', required=True)
    ask.add_argument('--begin', help='a network to carry on from, as --state wrote it')
    ask.add_argument('--state', help='where to put the network for that')
    ask.add_argument('--full', help='where to put the same network at full precision')
    ask.add_argument('--machine', default=platform.machine())
    a = ask.parse_args()
    torch.set_num_threads(a.threads)
    head, seen, plans, kinds = read_rows(a.rows)
    began = time.process_time()
    net = train(seen, plans, a.method, a.seed, a.steps, None if a.plain_draw else kinds, a.hidden, early=a.early, batch=a.batch, rate=a.rate, muon=a.muon, near=a.near, begin=a.begin)
    if a.state:
        torch.save(net.state_dict(), a.state)
    trained = {'rows': head['name'], 'demos': head['demos'], 'seed': a.seed, 'steps': a.steps, 'minutes': round((time.process_time() - began) / 60, 2), 'machine': a.machine}
    save(a.out, net, a.method, trained)
    if a.full:
        save(a.full, net, a.method, trained, full=True)
    print(f"{a.out}: {len(seen)} rows, {trained['minutes']} minutes", flush=True)


if __name__ == '__main__':
    main()
