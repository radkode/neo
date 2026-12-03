import { afterEach, describe, expect, it } from 'vitest';
import { chmod, mkdir, writeFile } from 'node:fs/promises';
import { delimiter, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execa } from 'execa';
import { createTempDir, type TempDir } from '../../utils/test-helpers.js';

const repoRoot = fileURLToPath(new URL('../../../', import.meta.url));
const cliPath = join(repoRoot, 'src', 'cli.ts');
const tsxImport = import.meta.resolve('tsx');
const tempDirs: TempDir[] = [];

afterEach(async () => {
  await Promise.all(tempDirs.splice(0).map((tempDir) => tempDir.cleanup()));
});

async function setup() {
  const tempDir = await createTempDir('neo-branch-cleanup-');
  tempDirs.push(tempDir);
  const repo = join(tempDir.path, 'repo');
  const prs = join(tempDir.path, 'prs');
  const bin = join(tempDir.path, 'bin');
  await Promise.all([mkdir(repo), mkdir(prs), mkdir(bin)]);
  await writeFile(
    join(bin, 'gh'),
    `#!/bin/sh\nwhile [ $# -gt 0 ]; do if [ "$1" = "--head" ]; then b="$2"; fi; shift; done\ncat "${prs}/$b.json" 2>/dev/null || exit 1\n`
  );
  await chmod(join(bin, 'gh'), 0o755);

  const env: NodeJS.ProcessEnv = {
    ...process.env,
    GIT_CONFIG_GLOBAL: '/dev/null',
    GIT_CONFIG_NOSYSTEM: '1',
    NO_COLOR: '1',
    PATH: `${bin}${delimiter}${process.env['PATH'] ?? ''}`,
    TSX_TSCONFIG_PATH: join(repoRoot, 'tsconfig.json'),
  };
  for (const name of ['GIT_DIR', 'GIT_WORK_TREE', 'GIT_INDEX_FILE', 'GIT_COMMON_DIR']) {
    delete env[name];
  }

  const git = async (args: string[]) =>
    (await execa('git', args, { cwd: repo, env })).stdout.trim();
  const commit = async (file: string, content: string) => {
    await writeFile(join(repo, file), content);
    await git(['add', file]);
    await git(['commit', '-q', '-m', `change ${file}`]);
    return git(['rev-parse', 'HEAD']);
  };
  await git(['init', '-q', '--initial-branch=main']);
  await git(['config', 'user.name', 'Neo Test']);
  await git(['config', 'user.email', 'neo@example.com']);
  await commit('base.txt', 'base\n');

  const exists = async (branch: string) => {
    try {
      await git(['rev-parse', '--verify', '--quiet', `refs/heads/${branch}`]);
      return true;
    } catch {
      return false;
    }
  };
  const cleanup = () =>
    execa(process.execPath, ['--import', tsxImport, cliPath, 'git', 'branch', '--yes'], {
      cwd: repo,
      env,
      reject: false,
    });
  const setPrs = (branch: string, list: object[]) =>
    writeFile(join(prs, `${branch}.json`), JSON.stringify(list));

  return { git, commit, exists, cleanup, setPrs };
}

describe.skipIf(process.platform === 'win32')('neo git branch cleanup', () => {
  it('never force-deletes a branch whose tip is not in a merged PR', async () => {
    const { git, commit, exists, cleanup, setPrs } = await setup();

    // A near match: main later gets nearly the same lines, but this branch was never merged.
    await git(['switch', '-q', '-c', 'near-match']);
    await commit('dup.txt', 'one\ntwo\nthree\nfour\nfive\n');
    await git(['switch', '-q', 'main']);
    await commit('dup.txt', 'one\ntwo\nthree\nfour\nfive\nsix\n');

    // Squash-merged, then advanced with more work.
    await git(['switch', '-q', '-c', 'advanced']);
    const mergedHead = await commit('adv.txt', 'merged\n');
    await commit('adv-more.txt', 'unmerged follow-up\n');
    await git(['switch', '-q', 'main']);
    await setPrs('advanced', [
      {
        state: 'MERGED',
        url: 'https://github.com/o/r/pull/7',
        headRefOid: mergedHead,
        baseRefName: 'main',
      },
    ]);

    // Squash-merged exactly at its tip.
    await git(['switch', '-q', '-c', 'squashed']);
    const squashedTip = await commit('sq.txt', 'squashed\n');
    await git(['switch', '-q', 'main']);
    await setPrs('squashed', [
      {
        state: 'MERGED',
        url: 'https://github.com/o/r/pull/8',
        headRefOid: squashedTip,
        baseRefName: 'main',
      },
    ]);

    const result = await cleanup();

    expect(result.exitCode, result.stderr).toBe(0);
    expect(await exists('near-match')).toBe(true);
    expect(await exists('advanced')).toBe(true);
    expect(await exists('squashed')).toBe(false);
  }, 30_000);
});
