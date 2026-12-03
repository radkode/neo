/**
 * Git worktree prune command
 * Removes linked worktrees whose work is already preserved: clean, unlocked,
 * not in use, and merged into the default branch or kept by a closed PR.
 */

import { Command } from '@commander-js/extra-typings';
import { execa } from 'execa';
import { readdir, readlink, realpath } from 'fs/promises';
import { confirm as confirmPrompt } from '@inquirer/prompts';
import { ui } from '@/utils/ui.js';
import { type Result, success, failure, isFailure } from '@/core/errors/index.js';
import { GitErrors, isNotGitRepository } from '@/utils/git-errors.js';
import { getRuntimeContext } from '@/utils/runtime-context.js';
import { emitJson } from '@/utils/output.js';
import { runAction } from '@/utils/run-action.js';
import { parseWorktreeList, pathExists, type WorktreeInfo } from './utils.js';

export interface PullRequestInfo {
  number: number;
  state: 'OPEN' | 'CLOSED' | 'MERGED';
  /** Whether the worktree HEAD is the PR head or an ancestor of it. */
  containsHead: boolean;
}

export interface WorktreeFacts {
  path: string;
  branch: string | null;
  head: string;
  isLocked: boolean;
  isPrunable: boolean;
  /** Lives outside the main worktree, e.g. one another tool manages. */
  outsideRepo: boolean;
  /** Another worktree lives under its path, so removing it would delete that one too. */
  containsWorktree: boolean;
  isDirty: boolean;
  /** A rebase, merge, cherry-pick, revert or bisect is paused in it. */
  operationInProgress: boolean;
  inUse: boolean;
  onDefaultBranch: boolean;
  patchEquivalent: boolean;
  pullRequests: PullRequestInfo[] | null;
}

export type PruneVerdict =
  { action: 'remove'; reason: string } | { action: 'keep'; reason: string; openPr?: number };

/**
 * Decide whether a worktree is safe to remove. Every keep condition wins over
 * every remove condition.
 */
export function classifyWorktree(facts: WorktreeFacts): PruneVerdict {
  if (facts.outsideRepo) return { action: 'keep', reason: 'outside this repository' };
  if (facts.containsWorktree) return { action: 'keep', reason: 'another worktree lives inside it' };
  if (facts.isLocked) return { action: 'keep', reason: 'locked' };
  if (facts.isDirty) return { action: 'keep', reason: 'uncommitted or untracked changes' };
  if (facts.operationInProgress) {
    return { action: 'keep', reason: 'a rebase, merge or bisect is in progress' };
  }
  if (facts.inUse) return { action: 'keep', reason: 'a process is running inside it' };

  const openPr = facts.pullRequests?.find((pr) => pr.state === 'OPEN');
  if (openPr) return { action: 'keep', reason: `open PR #${openPr.number}`, openPr: openPr.number };

  if (facts.onDefaultBranch) return { action: 'remove', reason: 'merged into default branch' };
  if (facts.patchEquivalent) {
    return { action: 'remove', reason: 'every commit is already on default branch' };
  }

  const preserved = facts.pullRequests?.find((pr) => pr.state !== 'OPEN' && pr.containsHead);
  if (preserved) {
    return {
      action: 'remove',
      reason: `${preserved.state === 'MERGED' ? 'merged' : 'closed'} PR #${preserved.number}`,
    };
  }

  if (facts.pullRequests === null) {
    return { action: 'keep', reason: 'unmerged, and GitHub PRs were not checked' };
  }
  return { action: 'keep', reason: 'unmerged work' };
}

interface PruneOptions {
  fetch?: boolean;
  github?: boolean;
}

interface PrunePlanEntry {
  path: string;
  branch: string | null;
  head: string;
  verdict: PruneVerdict;
}

async function git(args: string[], cwd?: string): Promise<string> {
  const { stdout } = await execa('git', cwd ? ['-C', cwd, ...args] : args);
  return stdout.trim();
}

async function gitSucceeds(args: string[]): Promise<boolean> {
  const { exitCode } = await execa('git', args, { reject: false });
  return exitCode === 0;
}

async function resolveDefaultRef(): Promise<{ ref: string; branch: string }> {
  let branch = 'main';
  try {
    const ref = await git(['symbolic-ref', '--quiet', 'refs/remotes/origin/HEAD']);
    branch = ref.replace('refs/remotes/origin/', '');
  } catch {
    const remote = await git(['ls-remote', '--symref', 'origin', 'HEAD']).catch(() => '');
    branch = /^ref: refs\/heads\/(\S+)\s+HEAD$/m.exec(remote)?.[1] ?? branch;
  }
  return { ref: `refs/remotes/origin/${branch}`, branch };
}

/** owner/repo of origin on GitHub, or null when origin is not a GitHub remote. */
async function originGitHubRepo(): Promise<string | null> {
  const url = await git(['remote', 'get-url', 'origin']).catch(() => '');
  const match = /github\.com[:/]([^/]+)\/([^/]+?)(?:\.git)?\/?$/.exec(url);
  return match ? `${match[1]}/${match[2]}` : null;
}

const OPERATION_MARKERS = [
  'rebase-merge',
  'rebase-apply',
  'MERGE_HEAD',
  'CHERRY_PICK_HEAD',
  'REVERT_HEAD',
  'BISECT_LOG',
];

async function operationInProgress(worktreePath: string): Promise<boolean> {
  const paths = await git(
    ['rev-parse', '--path-format=absolute', ...OPERATION_MARKERS.flatMap((m) => ['--git-path', m])],
    worktreePath
  ).catch(() => null);
  if (paths === null) return true;
  const exists = await Promise.all(paths.split('\n').map((path) => pathExists(path)));
  return exists.some(Boolean);
}

async function canonicalPath(path: string): Promise<string> {
  try {
    return await realpath(path);
  } catch {
    return path;
  }
}

/**
 * Working directories of every process we can see. Null when they cannot be
 * read, which callers treat as "every worktree may be in use".
 */
async function listProcessCwds(): Promise<string[] | null> {
  if (process.platform === 'linux') {
    try {
      const pids = (await readdir('/proc')).filter((name) => /^\d+$/.test(name));
      const cwds = await Promise.all(
        pids.map((pid) => readlink(`/proc/${pid}/cwd`).catch(() => null))
      );
      return cwds.filter((cwd): cwd is string => cwd !== null);
    } catch {
      return null;
    }
  }
  const result = await execa('lsof', ['-a', '-d', 'cwd', '-Fn'], { reject: false });
  if (result.failed && !result.stdout) return null;
  return result.stdout
    .split('\n')
    .filter((line) => line.startsWith('n'))
    .map((line) => line.slice(1));
}

function isInside(cwd: string, root: string): boolean {
  return cwd === root || cwd.startsWith(`${root}/`);
}

interface GhPr {
  number: number;
  state: 'OPEN' | 'CLOSED' | 'MERGED';
  headRefOid: string;
}

async function ghAvailable(): Promise<boolean> {
  const result = await execa('gh', ['auth', 'status'], { reject: false });
  return result.exitCode === 0;
}

const PR_LIMIT = 100;

async function findPullRequests(wt: WorktreeInfo, repo: string): Promise<GhPr[]> {
  const selector = wt.branch ? ['--head', wt.branch] : ['--search', wt.head];
  const { stdout } = await execa('gh', [
    'pr',
    'list',
    '--repo',
    repo,
    '--state',
    'all',
    '--limit',
    String(PR_LIMIT),
    '--json',
    'number,state,headRefOid',
    ...selector,
  ]);
  const prs = JSON.parse(stdout) as GhPr[];
  if (prs.length >= PR_LIMIT) throw new Error('PR list may be truncated');
  return prs;
}

async function prContainsHead(pr: GhPr, head: string): Promise<boolean> {
  if (pr.headRefOid === head) return true;
  if (!(await gitSucceeds(['cat-file', '-e', `${pr.headRefOid}^{commit}`]))) {
    await execa('git', ['fetch', '--quiet', '--no-tags', 'origin', `refs/pull/${pr.number}/head`], {
      reject: false,
    });
  }
  return gitSucceeds(['merge-base', '--is-ancestor', head, pr.headRefOid]);
}

async function patchEquivalent(defaultRef: string, head: string): Promise<boolean> {
  // git cherry skips merge commits, so a merge's own resolution would go unchecked.
  const merges = await git(['rev-list', '--merges', '--count', `${defaultRef}..${head}`]).catch(
    () => null
  );
  if (merges !== '0') return false;
  const out = await git(['cherry', defaultRef, head]).catch(() => null);
  if (!out) return false;
  return out.split('\n').every((line) => line.startsWith('- '));
}

async function gatherFacts(
  wt: WorktreeInfo & { isPrunable: boolean },
  ctx: {
    defaultRef: string;
    mainRoot: string;
    cwds: string[] | null;
    githubRepo: string | null;
    worktreeRoots: string[];
  }
): Promise<WorktreeFacts> {
  const root = await canonicalPath(wt.path);
  const containsWorktree = ctx.worktreeRoots.some(
    (other) => other !== root && isInside(other, root)
  );
  const status = await execa(
    'git',
    ['-C', wt.path, 'status', '--porcelain', '--untracked-files=all'],
    { reject: false }
  );
  const isDirty = status.exitCode !== 0 || status.stdout.trim().length > 0;
  const inUse = ctx.cwds === null || ctx.cwds.some((cwd) => isInside(cwd, root));
  const onDefaultBranch = await gitSucceeds([
    'merge-base',
    '--is-ancestor',
    wt.head,
    ctx.defaultRef,
  ]);
  const equivalent = onDefaultBranch ? false : await patchEquivalent(ctx.defaultRef, wt.head);

  let pullRequests: PullRequestInfo[] | null = null;
  if (ctx.githubRepo) {
    try {
      const prs = await findPullRequests(wt, ctx.githubRepo);
      pullRequests = [];
      for (const pr of prs) {
        const containsHead = pr.state === 'OPEN' ? false : await prContainsHead(pr, wt.head);
        pullRequests.push({ number: pr.number, state: pr.state, containsHead });
      }
    } catch {
      pullRequests = null;
    }
  }

  return {
    path: wt.path,
    branch: wt.branch,
    head: wt.head,
    isLocked: wt.isLocked,
    isPrunable: wt.isPrunable,
    outsideRepo: !isInside(root, ctx.mainRoot),
    containsWorktree,
    isDirty,
    operationInProgress: await operationInProgress(wt.path),
    inUse,
    onDefaultBranch,
    patchEquivalent: equivalent,
    pullRequests,
  };
}

function parseWithPrunable(output: string): Array<WorktreeInfo & { isPrunable: boolean }> {
  const prunable = new Set(
    output
      .trim()
      .split('\n\n')
      .filter((entry) => entry.split('\n').some((line) => line.startsWith('prunable')))
      .map((entry) => entry.split('\n')[0]?.substring(9))
  );
  return parseWorktreeList(output).map((wt, index) => ({
    ...wt,
    isMain: index === 0 || wt.isMain,
    isPrunable: prunable.has(wt.path),
  }));
}

function renderPlan(plan: PrunePlanEntry[], staleMetadata: number): void {
  const removals = plan.filter((entry) => entry.verdict.action === 'remove');
  const kept = plan.filter((entry) => entry.verdict.action === 'keep');
  for (const entry of removals) {
    ui.success(`remove  ${entry.path}  (${entry.verdict.reason})`);
  }
  for (const entry of kept) {
    ui.muted(`keep    ${entry.path}  (${entry.verdict.reason})`);
  }
  if (staleMetadata > 0) {
    ui.info(`${staleMetadata} worktree record(s) point at missing directories`);
  }
}

/**
 * Execute the worktree prune command
 */
export async function executeWorktreePrune(
  options: PruneOptions
): Promise<Result<{ failed: number }>> {
  const rtCtx = getRuntimeContext();

  try {
    if (options.fetch !== false) {
      await execa('git', ['fetch', '--quiet', '--prune', 'origin'], { reject: false });
    }

    const { ref: defaultRef, branch: defaultBranch } = await resolveDefaultRef();
    const all = parseWithPrunable(await git(['worktree', 'list', '--porcelain']));
    const linked = all.filter((wt) => !wt.isMain);
    const mainRoot = await canonicalPath(all[0]?.path ?? process.cwd());
    const staleMetadata = linked.filter((wt) => wt.isPrunable).length;
    const candidates = linked.filter((wt) => !wt.isPrunable);

    const github = options.github !== false && candidates.length > 0 && (await ghAvailable());
    const githubRepo = github ? await originGitHubRepo() : null;
    const protectedBranches = new Set([defaultBranch, 'main', 'master']);
    const cwds = candidates.length > 0 ? await listProcessCwds() : [];
    const worktreeRoots = await Promise.all(candidates.map((wt) => canonicalPath(wt.path)));

    const plan: PrunePlanEntry[] = [];
    let githubFailures = 0;
    for (const wt of candidates) {
      const facts = await gatherFacts(wt, {
        defaultRef,
        mainRoot,
        cwds,
        githubRepo,
        worktreeRoots,
      });
      if (facts.pullRequests === null) githubFailures += 1;
      plan.push({
        path: wt.path,
        branch: wt.branch,
        head: wt.head,
        verdict: classifyWorktree(facts),
      });
    }

    const removals = plan.filter((entry) => entry.verdict.action === 'remove');
    if (rtCtx.format !== 'json') renderPlan(plan, staleMetadata);

    let apply = rtCtx.yes;
    if (!apply && (removals.length > 0 || staleMetadata > 0) && !rtCtx.nonInteractive) {
      apply = await confirmPrompt({
        message: `Remove ${removals.length} worktree(s)${staleMetadata > 0 ? ` and ${staleMetadata} stale record(s)` : ''}?`,
        default: false,
      });
    }

    const removed: Array<{ path: string; branch: string | null; branchDeleted: boolean }> = [];
    const failed: Array<{ path: string; error: string }> = [];

    if (apply) {
      for (const entry of removals) {
        const head = await git(['rev-parse', 'HEAD'], entry.path).catch(() => null);
        if (head !== entry.head) {
          failed.push({ path: entry.path, error: 'HEAD moved since it was checked' });
          continue;
        }
        const root = await canonicalPath(entry.path);
        const current = parseWorktreeList(await git(['worktree', 'list', '--porcelain']));
        const currentRoots = await Promise.all(current.map((wt) => canonicalPath(wt.path)));
        if (currentRoots.some((other) => other !== root && isInside(other, root))) {
          failed.push({ path: entry.path, error: 'another worktree now lives inside it' });
          continue;
        }
        const result = await execa('git', ['worktree', 'remove', entry.path], { reject: false });
        if (result.exitCode !== 0) {
          failed.push({ path: entry.path, error: result.stderr.trim() });
          continue;
        }
        let branchDeleted = false;
        if (entry.branch && !protectedBranches.has(entry.branch)) {
          // Compare-and-delete: only if the branch still points at the commit we checked.
          branchDeleted = await gitSucceeds([
            'update-ref',
            '-d',
            `refs/heads/${entry.branch}`,
            head,
          ]);
        }
        removed.push({ path: entry.path, branch: entry.branch, branchDeleted });
      }
      if (staleMetadata > 0) {
        const pruned = await execa('git', ['worktree', 'prune'], { reject: false });
        if (pruned.exitCode !== 0) {
          failed.push({ path: '(stale worktree records)', error: pruned.stderr.trim() });
        }
      }
    }

    if (rtCtx.format !== 'json') {
      if (!apply) {
        ui.muted(
          removals.length > 0 || staleMetadata > 0
            ? 'Dry run. Re-run with --yes to remove.'
            : 'Nothing to prune.'
        );
      } else {
        for (const entry of removed) {
          ui.success(
            `Removed ${entry.path}${
              entry.branchDeleted
                ? ` and branch ${entry.branch}`
                : entry.branch
                  ? ` (kept branch ${entry.branch})`
                  : ''
            }`
          );
        }
        for (const entry of failed) ui.error(`Could not remove ${entry.path}: ${entry.error}`);
      }
    }

    emitJson({
      ok: failed.length === 0,
      command: 'git.worktree.prune',
      applied: apply,
      defaultBranch,
      githubChecked: githubRepo !== null && githubFailures === 0,
      plan: plan.map((entry) => ({
        path: entry.path,
        branch: entry.branch,
        action: entry.verdict.action,
        reason: entry.verdict.reason,
      })),
      removed,
      failed,
      staleMetadata,
    });

    return success({ failed: failed.length });
  } catch (error) {
    if (isNotGitRepository(error)) {
      return failure(GitErrors.notARepository('worktree prune'));
    }
    return failure(GitErrors.unknown('worktree prune', error));
  }
}

/**
 * Create the worktree prune subcommand
 */
export function createWorktreePruneCommand(): Command {
  const command = new Command('prune');

  command
    .description(
      'Remove clean, unlocked, idle worktrees whose work is merged or kept by a closed PR (dry run unless --yes)'
    )
    .option('--no-fetch', 'skip fetching origin first')
    .option('--no-github', 'skip the GitHub pull request lookup')
    .action(
      runAction(async (options) => {
        const result = await executeWorktreePrune(options);
        if (isFailure(result)) {
          throw result.error;
        }
        // The payload already lists each failure; only the exit code is left to set.
        if (result.data.failed > 0) process.exitCode = 1;
      })
    );

  return command;
}
