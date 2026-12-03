import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { chmod, mkdir, writeFile } from 'node:fs/promises';
import { delimiter, join } from 'node:path';
import { execa } from 'execa';
import { deleteBranchAt, findMergeEvidence } from '../../src/utils/merge-evidence.js';
import { createTempDir, type TempDir } from './test-helpers.js';

interface Pr {
  number?: number;
  state: string;
  url: string;
  headRefOid: string;
  baseRefName: string;
}

let tempDir: TempDir;
let repo: string;
let ghFixtures: string;
const isolatedEnv = ['PATH', 'GIT_CONFIG_GLOBAL', 'GIT_CONFIG_NOSYSTEM'] as const;
const savedEnv = Object.fromEntries(isolatedEnv.map((name) => [name, process.env[name]]));

async function git(args: string[], cwd = repo): Promise<string> {
  const { stdout } = await execa('git', args, { cwd });
  return stdout.trim();
}

async function commit(file: string, content: string, cwd = repo): Promise<string> {
  await writeFile(join(cwd, file), content);
  await git(['add', file], cwd);
  await git(['commit', '-q', '-m', `change ${file}`], cwd);
  return git(['rev-parse', 'HEAD'], cwd);
}

async function setPrs(branch: string, prs: Pr[]): Promise<void> {
  await writeFile(join(ghFixtures, `${branch}.json`), JSON.stringify(prs));
}

const merged = (headRefOid: string, baseRefName = 'main'): Pr => ({
  state: 'MERGED',
  url: `https://github.com/o/r/pull/${headRefOid.slice(0, 4)}`,
  headRefOid,
  baseRefName,
});

beforeAll(async () => {
  tempDir = await createTempDir('neo-merge-evidence-');
  repo = join(tempDir.path, 'repo');
  ghFixtures = join(tempDir.path, 'prs');
  const bin = join(tempDir.path, 'bin');
  await Promise.all([mkdir(repo), mkdir(ghFixtures), mkdir(bin)]);

  // Fake gh: `gh pr list --head <branch> ...` prints prs/<branch>.json, or fails when absent.
  const gh = join(bin, 'gh');
  await writeFile(
    gh,
    `#!/bin/sh\nwhile [ $# -gt 0 ]; do if [ "$1" = "--head" ]; then b="$2"; fi; shift; done\ncat "${ghFixtures}/$b.json" 2>/dev/null || exit 1\n`
  );
  await chmod(gh, 0o755);
  process.env['PATH'] = `${bin}${delimiter}${savedEnv['PATH'] ?? ''}`;
  process.env['GIT_CONFIG_GLOBAL'] = '/dev/null';
  process.env['GIT_CONFIG_NOSYSTEM'] = '1';

  for (const name of ['GIT_DIR', 'GIT_WORK_TREE', 'GIT_INDEX_FILE', 'GIT_COMMON_DIR']) {
    delete process.env[name];
  }
  await git(['init', '-q', '--initial-branch=main']);
  await git(['config', 'user.name', 'Neo Test']);
  await git(['config', 'user.email', 'neo@example.com']);
  await commit('base.txt', 'base\n');
});

afterAll(async () => {
  for (const name of isolatedEnv) {
    if (savedEnv[name] === undefined) delete process.env[name];
    else process.env[name] = savedEnv[name];
  }
  await tempDir.cleanup();
});

async function branchWithCommits(name: string, count: number, label = name): Promise<string[]> {
  await git(['switch', '-q', '-c', name, 'main']);
  const tips: string[] = [];
  for (let i = 0; i < count; i++) tips.push(await commit(`${name}-${i}.txt`, `${label} ${i}\n`));
  await git(['switch', '-q', 'main']);
  return tips;
}

describe.skipIf(process.platform === 'win32')('findMergeEvidence', () => {
  it('treats a tip contained in the base ref as merged without asking GitHub', async () => {
    await git(['switch', '-q', '-c', 'contained', 'main']);
    await git(['switch', '-q', 'main']);
    const evidence = await findMergeEvidence('contained', 'main', 'main', repo);
    expect(evidence).toEqual({ merged: true, tip: await git(['rev-parse', 'contained']) });
  });

  it('accepts a PR merged into the base whose head is exactly the local tip', async () => {
    const [tip] = await branchWithCommits('squashed', 1);
    await setPrs('squashed', [merged(tip!)]);
    const evidence = await findMergeEvidence('squashed', 'main', 'main', repo);
    expect(evidence.merged).toBe(true);
    expect(evidence.prUrl).toBe(merged(tip!).url);
  });

  it('accepts a local tip that is behind the merged PR head', async () => {
    const [first, second] = await branchWithCommits('behind', 2);
    await git(['branch', '-f', 'behind', first!]);
    await setPrs('behind', [merged(second!)]);
    expect((await findMergeEvidence('behind', 'main', 'main', repo)).merged).toBe(true);
  });

  it('refuses a tip that advanced past the merged PR head', async () => {
    const [first, second] = await branchWithCommits('advanced', 2);
    await setPrs('advanced', [merged(first!)]);
    const evidence = await findMergeEvidence('advanced', 'main', 'main', repo);
    expect(evidence).toMatchObject({ merged: false, tip: second });
    expect(evidence.reason).toContain(`local tip ${second!.slice(0, 7)}`);
  });

  it('refuses a reused branch name whose merged PR was an unrelated commit', async () => {
    const [oldTip] = await branchWithCommits('reused', 1);
    await git(['branch', '-D', 'reused']);
    const [newTip] = await branchWithCommits('reused', 1, 'reused again');
    expect(newTip).not.toBe(oldTip);
    await setPrs('reused', [merged(oldTip!)]);
    expect((await findMergeEvidence('reused', 'main', 'main', repo)).merged).toBe(false);
  });

  it('looks at every PR for the head, not just the first', async () => {
    const [tip] = await branchWithCommits('several', 1);
    await setPrs('several', [
      { ...merged('f'.repeat(40)), url: 'https://github.com/o/r/pull/1' },
      { ...merged(tip!), state: 'OPEN', url: 'https://github.com/o/r/pull/2' },
      { ...merged(tip!), url: 'https://github.com/o/r/pull/3' },
    ]);
    const evidence = await findMergeEvidence('several', 'main', 'main', repo);
    expect(evidence).toMatchObject({ merged: true, prUrl: 'https://github.com/o/r/pull/3' });
  });

  it('refuses a PR merged into a different base', async () => {
    const [tip] = await branchWithCommits('stacked', 1);
    await setPrs('stacked', [merged(tip!, 'jacek/parent')]);
    const evidence = await findMergeEvidence('stacked', 'main', 'main', repo);
    expect(evidence.merged).toBe(false);
    expect(evidence.reason).toContain('jacek/parent');
  });

  it('refuses an open PR at the local tip', async () => {
    const [tip] = await branchWithCommits('open', 1);
    await setPrs('open', [{ ...merged(tip!), state: 'OPEN' }]);
    expect(await findMergeEvidence('open', 'main', 'main', repo)).toMatchObject({
      merged: false,
      reason: 'its PR is open',
    });
  });

  it('fetches a merged PR head that only the remote has', async () => {
    const origin = join(tempDir.path, 'origin.git');
    const other = join(tempDir.path, 'other');
    await git(['init', '-q', '--bare', origin], tempDir.path);
    await git(['remote', 'add', 'origin', origin]);
    const [tip] = await branchWithCommits('updated', 1);
    await git(['push', '-q', 'origin', 'main', 'updated']);
    await git(['clone', '-q', '--branch', 'updated', origin, other], tempDir.path);
    await git(['config', 'user.name', 'Other'], other);
    await git(['config', 'user.email', 'other@example.com'], other);
    const remoteHead = await commit('suggestion.txt', 'applied on GitHub\n', other);
    await git(['push', '-q', 'origin', 'HEAD:refs/pull/9/head'], other);
    await expect(git(['cat-file', '-e', `${remoteHead}^{commit}`])).rejects.toThrow();

    await setPrs('updated', [{ ...merged(remoteHead), number: 9 }]);
    expect(await findMergeEvidence('updated', 'main', 'main', repo)).toMatchObject({
      merged: true,
      tip,
    });

    await setPrs('updated', [{ ...merged('e'.repeat(40)), number: 99 }]);
    const missing = await findMergeEvidence('updated', 'main', 'main', repo);
    expect(missing.merged).toBeNull();
    expect(missing.reason).toContain('could not be fetched');
  });

  it('reports no evidence for a near-duplicate patch when GitHub knows no PR', async () => {
    await git(['switch', '-q', '-c', 'near-match', 'main']);
    await commit('dup.txt', 'one\ntwo\nthree\nfour\nfive\n');
    await git(['switch', '-q', 'main']);
    await commit('dup.txt', 'one\ntwo\nthree\nfour\nfive\nsix\n');
    expect((await findMergeEvidence('near-match', 'main', 'main', repo)).merged).toBeNull();
  });
});

describe.skipIf(process.platform === 'win32')('deleteBranchAt', () => {
  it('deletes the branch at the expected tip', async () => {
    const [tip] = await branchWithCommits('delete-me', 1);
    await deleteBranchAt('delete-me', tip!, repo);
    await expect(
      git(['rev-parse', '--verify', '--quiet', 'refs/heads/delete-me'])
    ).rejects.toThrow();
  });

  it('keeps a branch that moved after its evidence was read', async () => {
    const [first, second] = await branchWithCommits('moved', 2);
    await expect(deleteBranchAt('moved', first!, repo)).rejects.toThrow(/moved from/);
    expect(await git(['rev-parse', 'moved'])).toBe(second);
  });
});
