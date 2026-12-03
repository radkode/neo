import { describe, expect, it } from 'vitest';
import { classifyWorktree, type WorktreeFacts } from '@/commands/git/worktree/prune.js';

function facts(overrides: Partial<WorktreeFacts> = {}): WorktreeFacts {
  return {
    path: '/repo/.worktrees/feature',
    branch: 'jacek/feature',
    head: 'a'.repeat(40),
    isLocked: false,
    isPrunable: false,
    outsideRepo: false,
    containsWorktree: false,
    isDirty: false,
    operationInProgress: false,
    inUse: false,
    onDefaultBranch: false,
    patchEquivalent: false,
    pullRequests: [],
    ...overrides,
  };
}

describe('classifyWorktree', () => {
  it('removes a clean, idle worktree merged into the default branch', () => {
    expect(classifyWorktree(facts({ onDefaultBranch: true }))).toEqual({
      action: 'remove',
      reason: 'merged into default branch',
    });
  });

  it('removes a rebased branch whose commits are all on the default branch', () => {
    expect(classifyWorktree(facts({ patchEquivalent: true })).action).toBe('remove');
  });

  it('removes a squash-merged branch whose HEAD is in the merged PR head', () => {
    const verdict = classifyWorktree(
      facts({ pullRequests: [{ number: 42, state: 'MERGED', containsHead: true }] })
    );
    expect(verdict).toEqual({ action: 'remove', reason: 'merged PR #42' });
  });

  it('removes a worktree kept by a closed PR', () => {
    const verdict = classifyWorktree(
      facts({ pullRequests: [{ number: 7, state: 'CLOSED', containsHead: true }] })
    );
    expect(verdict).toEqual({ action: 'remove', reason: 'closed PR #7' });
  });

  it('keeps a worktree with commits made after its PR merged', () => {
    const verdict = classifyWorktree(
      facts({ pullRequests: [{ number: 42, state: 'MERGED', containsHead: false }] })
    );
    expect(verdict).toEqual({ action: 'keep', reason: 'unmerged work' });
  });

  it('only reports an open PR, even when its commits are already merged', () => {
    const verdict = classifyWorktree(
      facts({
        onDefaultBranch: true,
        pullRequests: [
          { number: 3, state: 'MERGED', containsHead: true },
          { number: 9, state: 'OPEN', containsHead: false },
        ],
      })
    );
    expect(verdict).toEqual({ action: 'keep', reason: 'open PR #9', openPr: 9 });
  });

  it.each([
    ['locked', { isLocked: true }],
    ['uncommitted or untracked changes', { isDirty: true }],
    ['a rebase, merge or bisect is in progress', { operationInProgress: true }],
    ['a process is running inside it', { inUse: true }],
  ] as const)('keeps a merged worktree that is %s', (reason, override) => {
    expect(classifyWorktree(facts({ onDefaultBranch: true, ...override }))).toEqual({
      action: 'keep',
      reason,
    });
  });

  it('keeps a merged worktree that holds another worktree inside it', () => {
    expect(classifyWorktree(facts({ onDefaultBranch: true, containsWorktree: true }))).toEqual({
      action: 'keep',
      reason: 'another worktree lives inside it',
    });
  });

  it('keeps a merged worktree that lives outside the repository', () => {
    expect(classifyWorktree(facts({ onDefaultBranch: true, outsideRepo: true }))).toEqual({
      action: 'keep',
      reason: 'outside this repository',
    });
  });

  it('keeps unmerged work when GitHub could not be checked', () => {
    expect(classifyWorktree(facts({ pullRequests: null }))).toEqual({
      action: 'keep',
      reason: 'unmerged, and GitHub PRs were not checked',
    });
  });
});
