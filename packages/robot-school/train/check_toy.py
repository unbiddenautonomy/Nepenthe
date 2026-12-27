"""The smallest fork there is: one table, and two plans that are equally right. A sampler should return both, and plain
regression their middle, which nobody taught it. It trains three small networks for about a minute, and samples them
through the room's own code. Naming the noise takes longer to learn than naming the plan, so diffusion trains longer.

  python train/check_toy.py
"""
import json, subprocess, tempfile
from pathlib import Path

import torch

from check_export import ROOT
from train import OUTPUTS, SEEN, save, train

HALF = 0.5


def main():
    draw = torch.Generator().manual_seed(1)
    side = torch.randint(0, 2, (4000, 1), generator=draw) * 2.0 - 1
    plans = side * HALF + 0.02 * torch.randn(4000, OUTPUTS, generator=draw)
    seen = torch.zeros(4000, SEEN)
    torch.set_num_threads(2)
    bad = []
    with tempfile.TemporaryDirectory() as folder:
        for method, steps, taught in (('flow', 4, 1500), ('diffusion', 16, 9000), ('regression', 1, 1500)):
            net, file = train(seen, plans, method, 0, taught, hidden=64, turn=False, say=lambda *_, **__: None), Path(folder) / f'{method}.rsw'
            save(file, net, method, {'rows': 'toy', 'demos': {'planner': 0, 'human': 0}, 'seed': 0, 'steps': taught, 'minutes': 0, 'machine': 'toy'})
            got = json.loads(subprocess.run(['node', str(ROOT / 'tools/robot/run-net.ts'), str(file), '--sample', str(steps)], stdout=subprocess.PIPE, check=True).stdout)
            low, high = (sum(abs(v - c) < 0.15 for v in got) / len(got) for c in (-HALF, HALF))
            print(f'{method}: {low:.0%} at one plan, {high:.0%} at the other, {sum(abs(v) < 0.15 for v in got) / len(got):.0%} between them')
            good = all(abs(v) < 0.15 for v in got) if method == 'regression' else low > 0.3 and high > 0.3 and low + high > 0.9
            if not good:
                bad.append(method)
    if bad:
        raise SystemExit(f'These do not do what they should: {", ".join(bad)}.')


if __name__ == '__main__':
    main()
