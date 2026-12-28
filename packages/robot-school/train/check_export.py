"""Does the room's own arithmetic write what PyTorch writes from the same weights file?

It reads the file back into the Python network, puts 1,000 rows through both, and fails if any output differs by more
than 0.001. With --full it also says how far the shrunk file is from the same network at full precision.

  python train/check_export.py weights/flow.rsw
"""
import argparse, json, struct, subprocess
from pathlib import Path

import numpy as np
import torch

from train import INPUTS, OUTPUTS, SEEN, SEEN_FROM, SPEC, TIMES, Net

ROOT = Path(__file__).resolve().parents[3]


def load(file):
    raw = Path(file).read_bytes()
    size = struct.unpack('<I', raw[4:8])[0]
    head, at = json.loads(raw[8:8 + size]), 8 + size
    net = Net(head['hidden'], head['blocks'])
    with torch.no_grad():
        for made, layer in zip(head['layers'], net.layers):
            n, small, scales = made['in'] * made['out'], made['bits'] == 8, np.float32(1)
            if small:
                scales = np.frombuffer(raw, '<f4', made['out'], at)[:, None]
                at += 4 * made['out']
            w = np.frombuffer(raw, 'i1' if small else '<f4', n, at).reshape(made['out'], made['in']).astype('f4') * scales
            at += n if small else 4 * n
            layer.weight.copy_(torch.tensor(w))
            layer.bias.copy_(torch.tensor(np.frombuffer(raw, '<f4', made['out'], at).copy()))
            at += 4 * made['out']
    return head, net


def some_rows(n, seed=0):
    r = np.random.RandomState(seed)
    x = np.zeros((n, INPUTS), 'f4')
    x[:, :OUTPUTS] = r.randn(n, OUTPUTS)
    x[:, OUTPUTS:OUTPUTS + TIMES] = r.uniform(-1, 1, (n, TIMES))
    x[:, SEEN_FROM:SEEN_FROM + SEEN] = r.uniform(-1, 1, (n, SEEN))
    return x


if __name__ == '__main__':
    ask = argparse.ArgumentParser()
    ask.add_argument('weights', nargs='+')
    ask.add_argument('--full', help='the same network at full precision')
    a = ask.parse_args()
    x = some_rows(1000)
    for file in a.weights:
        head, net = load(file)
        with torch.no_grad():
            want = net(torch.tensor(x)).numpy()
        out = subprocess.run(['node', str(ROOT / 'tools/robot/run-net.ts'), str(Path(file).resolve())], input=x.tobytes(), stdout=subprocess.PIPE, check=True).stdout
        far = np.abs(np.frombuffer(out, '<f4').reshape(want.shape) - want).max()
        print(f'{file}: the two differ by {far:.2e} at most over {len(x)} rows')
        if a.full:
            with torch.no_grad():
                print(f'  shrinking moves an output by {np.abs(load(a.full)[1](torch.tensor(x)).numpy() - want).mean():.4f} on average')
        if not far <= 0.001:
            raise SystemExit('They do not agree.')
