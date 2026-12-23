import { execFileSync } from 'node:child_process';
import { mkdirSync, rmSync } from 'node:fs';
import { join, resolve } from 'node:path';

/** Project code never sees the site's own keys. */
const SECRET = /TOKEN|SECRET|CLOUDFLARE|DESK_KEY|AUTH/i;
export function run(cmd: string, args: string[], cwd: string) {
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !SECRET.test(k)));
  execFileSync(cmd, args, { cwd, stdio: 'inherit', env });
}
/** Fetches one commit into .scratch/<id>, with no history and no push address. */
export function fetchPinned(id: string, pin: { repo: string; commit: string }): string {
  const dir = resolve(join('.scratch', id));
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  const git = (...a: string[]) => execFileSync('git', a, { cwd: dir, encoding: 'utf8', env: { ...process.env, GIT_LFS_SKIP_SMUDGE: '1' } });
  const token = process.env.PROJECTS_READ_TOKEN;
  const auth = token ? ['-c', `http.extraHeader=Authorization: Basic ${Buffer.from(`x-access-token:${token}`).toString('base64')}`] : [];
  git('init', '-q');
  git(...auth, 'fetch', '-q', '--depth', '1', `https://github.com/${pin.repo}.git`, pin.commit);
  git('checkout', '-q', 'FETCH_HEAD');
  if (git('rev-parse', 'HEAD').trim() !== pin.commit) throw new Error(`${id}: the commit fetched is not the pinned one`);
  rmSync(join(dir, '.git'), { recursive: true, force: true });
  return dir;
}
