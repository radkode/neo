import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { chmod, mkdir, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { spawn, type ChildProcess } from 'node:child_process';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execa } from 'execa';
import { createTempDir, type TempDir } from '../../utils/test-helpers.js';

const repoRoot = fileURLToPath(new URL('../../../', import.meta.url));
const cliPath = join(repoRoot, 'src', 'cli.ts');
const tsxImport = import.meta.resolve('tsx');

let tempDir: TempDir;
let sleeper: ChildProcess | null = null;

const env: NodeJS.ProcessEnv = {
  ...process.env,
  CI: '1',
  GIT_CONFIG_GLOBAL: '/dev/null',
  GIT_CONFIG_NOSYSTEM: '1',
  GIT_TERMINAL_PROMPT: '0',
  NO_COLOR: '1',
  TSX_TSCONFIG_PATH: join(repoRoot, 'tsconfig.json'),
};
for (const name of ['GIT_DIR', 'GIT_WORK_TREE', 'GIT_INDEX_FILE', 'GIT_COMMON_DIR']) {
  delete env[name];
}

async function git(cwd: string, ...args: string[]): Promise<string> {
  const { stdout } = await execa('git', args, { cwd, env });
  return stdout.trim();
}

async function commit(cwd: string, file: string, content: string): Promise<void> {
  await writeFile(join(cwd, file), content);
  await git(cwd, 'add', file);
  await git(cwd, 'commit', '-q', '-m', `change ${file}`);
}

async function prune(repo: string, ...flags: string[]) {
  const { stdout, exitCode } = await execa(
    process.execPath,
    ['--import', tsxImport, cliPath, '--json', 'git', 'worktree', 'prune', '--no-github', ...flags],
    { cwd: repo, env, reject: false }
  );
  return { exitCode, ...JSON.parse(stdout) } as {
    exitCode: number;
    ok: boolean;
    failed: Array<{ path: string; error: string }>;
    applied: boolean;
    plan: Array<{ path: string; action: string; reason: string }>;
    removed: Array<{ path: string; branch: string | null; branchDeleted: boolean }>;
  };
}

/** Real repo with an origin and one linked worktree per case. */
async function fixture() {
  const origin = join(tempDir.path, 'origin.git');
  const repo = join(tempDir.path, 'repo');
  await execa('git', ['init', '-q', '--bare', '--initial-branch=main', origin], { env });
  await execa('git', ['clone', '-q', origin, repo], { env });
  await git(repo, 'config', 'user.name', 'Neo Test');
  await git(repo, 'config', 'user.email', 'neo@example.com');
  await git(repo, 'switch', '-q', '-c', 'main');
  await commit(repo, 'base.txt', 'base\n');
  await git(repo, 'push', '-q', '-u', 'origin', 'main');
  await git(repo, 'remote', 'set-head', 'origin', 'main');

  const wt = (name: string) => join(repo, '.worktrees', name);
  const add = (name: string) => git(repo, 'worktree', 'add', '-q', '-b', name, wt(name), 'main');

  // merged: fast-forwarded onto main
  await add('merged');
  await commit(wt('merged'), 'merged.txt', 'merged\n');
  // rebased: same patch landed on main under a different commit
  await add('rebased');
  await commit(wt('rebased'), 'rebased.txt', 'rebased\n');
  // evil-merge: every plain commit is on main, but its merge commit adds work found nowhere else
  await add('evil-merge');
  await commit(wt('evil-merge'), 'evil-a.txt', 'a\n');
  await git(repo, 'branch', 'evil-side', 'main');
  await git(repo, 'worktree', 'add', '-q', wt('evil-side'), 'evil-side');
  await commit(wt('evil-side'), 'evil-b.txt', 'b\n');
  await git(wt('evil-merge'), 'merge', '-q', '--no-ff', '--no-commit', 'evil-side');
  await writeFile(join(wt('evil-merge'), 'only-in-merge.txt'), 'unique\n');
  await git(wt('evil-merge'), 'add', 'only-in-merge.txt');
  await git(wt('evil-merge'), 'commit', '-q', '--no-edit');
  await git(repo, 'worktree', 'remove', wt('evil-side'));

  // nest: merged itself, but holds a dirty worktree under its ignored .worktrees/
  await add('nest');
  await commit(wt('nest'), '.gitignore', '.worktrees/\n');
  await commit(wt('nest'), 'nest.txt', 'nest\n');
  await mkdir(join(wt('nest'), '.worktrees'));
  const nested = join(wt('nest'), '.worktrees', 'inner');
  await git(repo, 'worktree', 'add', '-q', '-b', 'inner', nested, 'main');
  await writeFile(join(nested, 'base.txt'), 'inner edit\n');

  await git(repo, 'merge', '-q', '--ff-only', 'merged');
  await git(repo, 'merge', '-q', '--no-edit', 'nest');
  await git(repo, 'cherry-pick', 'rebased');
  await git(repo, 'cherry-pick', 'evil-merge^1', 'evil-side');
  await git(repo, 'push', '-q', 'origin', 'main');

  for (const name of ['dirty', 'untracked', 'locked', 'busy', 'bisecting']) {
    await add(name);
  }
  await git(wt('bisecting'), 'bisect', 'start');
  await writeFile(join(wt('dirty'), 'base.txt'), 'edited\n');
  await writeFile(join(wt('untracked'), 'new.txt'), 'new\n');
  await git(repo, 'worktree', 'lock', wt('locked'));
  await add('unmerged');
  await commit(wt('unmerged'), 'unmerged.txt', 'unmerged\n');

  sleeper = spawn('sleep', ['60'], { cwd: wt('busy'), stdio: 'ignore' });

  return { repo, wt, nested };
}

describe('neo git worktree prune (real repository)', () => {
  beforeEach(async () => {
    tempDir = await createTempDir('neo-worktree-prune-');
  });

  afterEach(async () => {
    sleeper?.kill();
    sleeper = null;
    await tempDir.cleanup();
  });

  it('dry run plans removal of merged worktrees only and changes nothing', async () => {
    const { repo, wt } = await fixture();

    const result = await prune(repo);

    expect(result.applied).toBe(false);
    const actions = Object.fromEntries(
      result.plan.map((entry) => [entry.path.split('/').pop(), entry.action])
    );
    expect(actions).toEqual({
      merged: 'remove',
      rebased: 'remove',
      dirty: 'keep',
      untracked: 'keep',
      locked: 'keep',
      busy: 'keep',
      bisecting: 'keep',
      'evil-merge': 'keep',
      unmerged: 'keep',
      nest: 'keep',
      inner: 'keep',
    });
    expect(result.plan.find((entry) => entry.path.endsWith('/nest'))?.reason).toBe(
      'another worktree lives inside it'
    );
    expect(existsSync(wt('merged'))).toBe(true);
  }, 60_000);

  it('--yes removes merged worktrees and their branches and keeps the rest', async () => {
    const { repo, wt, nested } = await fixture();

    const result = await prune(repo, '--yes');

    expect(result.applied).toBe(true);
    expect(result.removed.map((entry) => [entry.branch, entry.branchDeleted]).sort()).toEqual([
      ['merged', true],
      ['rebased', true],
    ]);
    expect(existsSync(wt('merged'))).toBe(false);
    expect(existsSync(wt('rebased'))).toBe(false);
    for (const kept of [
      'dirty',
      'untracked',
      'locked',
      'busy',
      'bisecting',
      'evil-merge',
      'unmerged',
      'nest',
    ]) {
      expect(existsSync(wt(kept))).toBe(true);
    }
    expect(existsSync(join(nested, 'base.txt'))).toBe(true);
    const branches = (await git(repo, 'branch', '--format=%(refname:short)')).split('\n').sort();
    expect(branches).toEqual([
      'bisecting',
      'busy',
      'dirty',
      'evil-merge',
      'evil-side',
      'inner',
      'locked',
      'main',
      'nest',
      'unmerged',
      'untracked',
    ]);
  }, 60_000);

  it('reports a failed removal in its one JSON document and exits 1', async () => {
    const { repo, wt } = await fixture();
    await chmod(wt('merged'), 0o555);

    try {
      const result = await prune(repo, '--yes');

      expect(result.exitCode).toBe(1);
      expect(result.ok).toBe(false);
      expect(result.failed.map((entry) => entry.path.split('/').pop())).toEqual(['merged']);
      expect(result.removed.map((entry) => entry.branch)).toEqual(['rebased']);
    } finally {
      await chmod(wt('merged'), 0o755).catch(() => undefined);
    }
  }, 60_000);
});
