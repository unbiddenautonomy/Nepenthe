"""The room's network on Push-T, the task that this kind of policy is usually measured on.

It trains the same network by the same three rules on Push-T's 206 public demonstrations, read as positions, and scores
it in the official simulator, gym-pusht. Success is the simulator's own: the T covers 95% of its target within 300
moves. Coverage is the share covered at the best moment. Each run is one line in the results file, and a line that is
there already is not made again.

  python train/pusht.py --seed 0 --method flow

The demonstrations are lerobot/pusht_keypoints, Apache 2.0. The simulator is huggingface/gym-pusht, Apache 2.0.
"""
import argparse, hashlib, json, platform, time, urllib.request
from pathlib import Path

import numpy as np
import torch

from train import OUTPUTS, input_rows, kept_signal, train
import train as room

DATA = 'https://huggingface.co/datasets/lerobot/pusht_keypoints/resolve/main/data/chunk-000/file-000.parquet'
SHA = '8b4d978eeeb99254ddead01e79ee70d95a0416e27438ca9438c89a1682598ae0'
WIDE, PLANS, CARRIES, KEYPOINTS, SEEN, FIRST_SEED = 512, OUTPUTS // 2, 8, 8, 36, 100000
STEPS = {'flow': (1, 2, 4, 8), 'direction': (4, 8), 'diffusion': (4, 8, 16, 100), 'diffusion-plan': (4, 8, 16, 100), 'regression': (1,)}


def seen_rows(before, now):
    """What the policy sees, told from the fingertip as in the room: 36 numbers from two states of 18."""
    tip, was = now[:, :2], before[:, :2]
    corners, were = now[:, 2:].reshape(-1, KEYPOINTS, 2), before[:, 2:].reshape(-1, KEYPOINTS, 2)
    return np.concatenate([(tip - 0.5) * 2, (tip - was) * 10, ((corners - tip[:, None]) * 3).reshape(-1, 2 * KEYPOINTS), ((corners - were) * 10).reshape(-1, 2 * KEYPOINTS)], 1).astype('f4')


def demonstrations(file):
    import pandas as pd
    if not file.exists():
        file.parent.mkdir(parents=True, exist_ok=True)
        urllib.request.urlretrieve(DATA, file)
    if hashlib.sha256(file.read_bytes()).hexdigest() != SHA:
        raise SystemExit('The demonstrations are not the file this was written for.')
    d = pd.read_parquet(file)
    states = np.concatenate([np.stack(d['observation.state']), np.stack(d['observation.environment_state'])], 1).astype('f4') / WIDE
    moves, episode = np.stack(d['action']).astype('f4') / WIDE, d['episode_index'].values
    seen, plans = [], []
    for e in np.unique(episode):
        s, m = states[episode == e], moves[episode == e]
        n = len(s)
        seen.append(seen_rows(s[np.maximum(np.arange(n) - 1, 0)], s))
        plans.append(m[np.minimum(np.arange(n)[:, None] + np.arange(PLANS), n - 1)] - s[:, None, :2])
    seen, plans = np.concatenate(seen), np.concatenate(plans)
    spread = np.sqrt((plans ** 2).mean((0, 2)))[None, :, None]
    return torch.tensor(seen), torch.tensor((plans / spread).reshape(len(plans), -1)), spread


@torch.no_grad()
def plan(net, method, steps, seen, draw):
    n, kept = len(seen), kept_signal()
    if method == 'regression':
        return net(input_rows(None, None, seen))
    x = torch.randn(n, OUTPUTS, generator=draw)
    if method.startswith('diffusion'):
        levels = room.SPEC['diffusion_levels'][str(steps)]
        for j, level in enumerate(levels):
            a, to = kept[level], kept[levels[j + 1]] if j + 1 < steps else torch.tensor(1.0)
            named = net(input_rows(x, torch.full((n,), float(level)), seen))
            clean = (named if method == 'diffusion-plan' else (x - (1 - a).sqrt() * named) / a.sqrt()).clamp(-room.SPEC['most'], room.SPEC['most'])
            x = to.sqrt() * clean + (1 - to).sqrt() * (x - a.sqrt() * clean) / (1 - a).sqrt()
        return x
    for j in range(steps):
        t = j / steps
        named = net(input_rows(x, torch.full((n,), 100 * t), seen))
        x = x + named / steps if method == 'direction' else named if j == steps - 1 else x + (named - x) / (1 - t) / steps
    return x


def score(net, method, steps, spread, episodes, seed, together=50):
    import gymnasium, gym_pusht  # noqa: F401
    draw, success, coverage = torch.Generator().manual_seed(seed), [], []
    envs = [gymnasium.make('gym_pusht/PushT-v0', obs_type='environment_state_agent_pos', max_episode_steps=300) for _ in range(together)]
    flat = lambda ob: np.concatenate([ob['agent_pos'], ob['environment_state']]).astype('f4') / WIDE
    for first in range(0, episodes, together):
        now = np.stack([flat(env.reset(seed=FIRST_SEED + first + i)[0]) for i, env in enumerate(envs)])
        before, best, done, over = now.copy(), np.zeros(together), np.zeros(together, bool), np.zeros(together, bool)
        while not over.all():
            to = plan(net, method, steps, torch.tensor(seen_rows(before, now)), draw).numpy().reshape(together, PLANS, 2) * spread + now[:, None, :2]
            for k in range(CARRIES):
                for i in np.flatnonzero(~over):
                    before[i] = now[i]
                    ob, _, ended, cut, info = envs[i].step(np.clip(to[i, k], 0, 1) * WIDE)
                    now[i], best[i], done[i] = flat(ob), max(best[i], info['coverage']), done[i] or info['is_success']
                    over[i] = ended or cut
        success += done.tolist()
        coverage += best.tolist()
    return float(np.mean(success)), float(np.mean(coverage))


def main():
    ask = argparse.ArgumentParser()
    ask.add_argument('--method', choices=tuple(STEPS), required=True)
    ask.add_argument('--seed', type=int, default=0)
    ask.add_argument('--steps', type=int, default=30000, help='training steps')
    ask.add_argument('--episodes', type=int, default=500)
    ask.add_argument('--data', type=Path, default=Path('/tmp/pusht/rows.parquet'))
    ask.add_argument('--out', type=Path, default=Path(__file__).parent.parent / 'board/pusht.jsonl')
    ask.add_argument('--machine', default=platform.machine())
    a = ask.parse_args()
    name = {'method': a.method, 'train_seed': a.seed, 'train_steps': a.steps}
    there = [json.loads(line) for line in a.out.read_text().splitlines()] if a.out.exists() else []
    if any(all(r[k] == v for k, v in name.items()) and r['episodes'] == a.episodes for r in there):
        print('Recorded already.')
        return
    torch.set_num_threads(1)
    seen, plans, spread = demonstrations(a.data)
    room.SEEN = SEEN
    began = time.process_time()
    # The T has a left and a right, and its target one place and one angle, so no row is turned or mirrored.
    net = train(seen, plans, a.method, a.seed, a.steps, turn=False)
    minutes = round((time.process_time() - began) / 60, 2)
    at = {}
    for steps in STEPS[a.method]:
        success, coverage = score(net, a.method, steps, spread, a.episodes, a.seed)
        at[steps] = {'success': round(success, 4), 'coverage': round(coverage, 4)}
        print(f'{a.method} {a.seed}, {steps} steps: success {success:.1%}, coverage {coverage:.3f}', flush=True)
    a.out.parent.mkdir(parents=True, exist_ok=True)
    with a.out.open('a') as f:
        f.write(json.dumps({'v': 1, 'recorded': time.strftime('%Y-%m-%d'), **name, 'demos': 206, 'rows': len(seen), 'minutes': minutes, 'episodes': a.episodes, 'machine': a.machine, 'at': at}) + '\n')


if __name__ == '__main__':
    main()
