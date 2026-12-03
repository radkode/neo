import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { mockProcessExit, createSpinnerMock, execaResult } from '../../utils/test-helpers.js';

// Mock all dependencies before importing the module
vi.mock('execa', () => ({
  execa: vi.fn(),
}));

vi.mock('@inquirer/prompts', () => ({
  select: vi.fn(),
  checkbox: vi.fn(),
  confirm: vi.fn(),
}));

vi.mock('@/utils/logger.js', () => ({
  logger: {
    debug: vi.fn(),
    error: vi.fn(),
    info: vi.fn(),
    warn: vi.fn(),
  },
}));

vi.mock('@/utils/ui.js', () => ({
  ui: {
    error: vi.fn(),
    info: vi.fn(),
    success: vi.fn(),
    warn: vi.fn(),
    muted: vi.fn(),
    keyValue: vi.fn(),
    section: vi.fn(),
    list: vi.fn(),
    spinner: vi.fn(() => createSpinnerMock()),
    newline: vi.fn(),
    plain: vi.fn(),
  },
}));

vi.mock('@/utils/merge-evidence.js', () => ({
  findMergeEvidence: vi.fn(),
  deleteBranchAt: vi.fn(),
}));

vi.mock('@/utils/validation.js', () => ({
  validate: vi.fn((_schema, value) => value),
  isValidationError: vi.fn().mockReturnValue(false),
}));

import { execa } from 'execa';
import { select, checkbox, confirm } from '@inquirer/prompts';
import { ui } from '@/utils/ui.js';
import { deleteBranchAt, findMergeEvidence } from '@/utils/merge-evidence.js';

describe('git branch command', () => {
  let consoleLogSpy: ReturnType<typeof vi.spyOn>;
  let exitMock: ReturnType<typeof mockProcessExit>;

  beforeEach(() => {
    consoleLogSpy = vi.spyOn(console, 'log').mockImplementation(() => {});
    exitMock = mockProcessExit();
    vi.clearAllMocks();
  });

  afterEach(() => {
    consoleLogSpy.mockRestore();
    exitMock.mockRestore();
    vi.resetAllMocks();
  });

  describe('command structure', () => {
    it('should create branch command with correct description', async () => {
      const { createBranchCommand } = await import('../../../src/commands/git/branch/index.js');
      const command = createBranchCommand();
      expect(command.name()).toBe('branch');
      expect(command.description()).toBe('Analyze and manage local git branches');
    });

    it('should have correct options defined', async () => {
      const { createBranchCommand } = await import('../../../src/commands/git/branch/index.js');
      const command = createBranchCommand();

      // Check that options are registered
      const helpText = command.helpInformation();
      expect(helpText).toContain('--dry-run');
      expect(helpText).toContain('--force');
    });
  });

  describe('schema validation', () => {
    it('should validate git branch options schema', async () => {
      const { gitBranchOptionsSchema } = await import('../../../src/types/schemas.js');

      // Test valid values
      const validOptions = { dryRun: true, force: false };
      expect(gitBranchOptionsSchema.parse(validOptions)).toEqual(validOptions);

      // Test empty options (all optional)
      expect(gitBranchOptionsSchema.parse({})).toEqual({});

      // Test with additional base options
      const withBaseOptions = { dryRun: true, verbose: true };
      expect(gitBranchOptionsSchema.parse(withBaseOptions)).toEqual(withBaseOptions);
    });

    it('should reject invalid option types', async () => {
      const { gitBranchOptionsSchema } = await import('../../../src/types/schemas.js');

      // Test invalid types
      expect(() => gitBranchOptionsSchema.parse({ dryRun: 'yes' })).toThrow();
      expect(() => gitBranchOptionsSchema.parse({ force: 1 })).toThrow();
    });
  });

  describe('integration with git commands', () => {
    it('should be integrated into git command group', async () => {
      const { createGitCommand } = await import('../../../src/commands/git/index.js');
      const gitCommand = createGitCommand();

      // Check that branch command is registered
      const subcommands = gitCommand.commands.map((cmd) => cmd.name());
      expect(subcommands).toContain('branch');
    });
  });

  describe('executeBranch', () => {
    it('should handle not being in a git repository', async () => {
      vi.mocked(execa).mockRejectedValue(new Error('not a git repository'));

      const { executeBranch } = await import('../../../src/commands/git/branch/index.js');
      const result = await executeBranch({});

      expect(result.success).toBe(false);
    });

    it('should analyze branches successfully with all tracked branches', async () => {
      // Mock git rev-parse (verify git repo)
      vi.mocked(execa).mockResolvedValueOnce(execaResult({ stdout: '.git' }));

      // Mock git branch -vv - all branches have remote tracking
      vi.mocked(execa).mockResolvedValueOnce(
        execaResult({
          stdout:
            '* main abc123 [origin/main] Initial commit\n  feature def456 [origin/feature] Feature work',
        })
      );

      const { executeBranch } = await import('../../../src/commands/git/branch/index.js');
      const result = await executeBranch({});

      expect(result.success).toBe(true);
      expect(ui.success).toHaveBeenCalledWith(
        expect.stringContaining('All branches are either protected')
      );
    });

    it('should show cleanup candidates in dry run mode', async () => {
      // Mock git rev-parse (verify git repo)
      vi.mocked(execa).mockResolvedValueOnce(execaResult({ stdout: '.git' }));

      // Mock git branch -vv with untracked branch
      vi.mocked(execa).mockResolvedValueOnce(
        execaResult({
          stdout: '* main abc123 [origin/main] Initial commit\n  old-feature def456 Old feature',
        })
      );

      const { executeBranch } = await import('../../../src/commands/git/branch/index.js');
      const result = await executeBranch({ dryRun: true });

      expect(result.success).toBe(true);
      expect(ui.warn).toHaveBeenCalledWith('Dry run mode - no branches will be deleted');
    });

    it('should prompt for cleanup action', async () => {
      // Mock git rev-parse
      vi.mocked(execa).mockResolvedValueOnce(execaResult({ stdout: '.git' }));

      // Mock git branch -vv with untracked branch
      vi.mocked(execa).mockResolvedValueOnce(
        execaResult({
          stdout: '* main abc123 [origin/main] Initial commit\n  old-feature def456 Old feature',
        })
      );

      // Mock user cancels
      vi.mocked(select).mockResolvedValueOnce('cancel');

      const { executeBranch } = await import('../../../src/commands/git/branch/index.js');
      const result = await executeBranch({});

      expect(result.success).toBe(true);
      expect(ui.muted).toHaveBeenCalledWith('Operation cancelled. No branches were deleted.');
    });

    it('should handle delete all action', async () => {
      // Mock git rev-parse
      vi.mocked(execa).mockResolvedValueOnce(execaResult({ stdout: '.git' }));

      // Mock git branch -vv with untracked branch
      vi.mocked(execa).mockResolvedValueOnce(
        execaResult({
          stdout: '* main abc123 [origin/main] Initial commit\n  old-feature def456 Old feature',
        })
      );

      // Mock user selects delete all
      vi.mocked(select).mockResolvedValueOnce('delete_all');
      vi.mocked(confirm).mockResolvedValueOnce(true);

      // Mock successful branch deletion
      vi.mocked(execa).mockResolvedValueOnce(execaResult({ stdout: '' }));

      const { executeBranch } = await import('../../../src/commands/git/branch/index.js');
      const result = await executeBranch({});

      expect(result.success).toBe(true);
      expect(ui.success).toHaveBeenCalledWith(expect.stringContaining('Deleted branch'));
    });

    it('should handle select specific branches action', async () => {
      // Mock git rev-parse
      vi.mocked(execa).mockResolvedValueOnce(execaResult({ stdout: '.git' }));

      // Mock git branch -vv with untracked branches
      vi.mocked(execa).mockResolvedValueOnce(
        execaResult({
          stdout: '* main abc123 [origin/main] Initial\n  feat-a def456 A\n  feat-b ghi789 B',
        })
      );

      // Mock user selects specific branches
      vi.mocked(select).mockResolvedValueOnce('delete_selected');
      vi.mocked(checkbox).mockResolvedValueOnce(['feat-a']);
      vi.mocked(confirm).mockResolvedValueOnce(true);

      // Mock successful branch deletion
      vi.mocked(execa).mockResolvedValueOnce(execaResult({ stdout: '' }));

      const { executeBranch } = await import('../../../src/commands/git/branch/index.js');
      const result = await executeBranch({});

      expect(result.success).toBe(true);
    });

    it('should handle no branches found error', async () => {
      // Mock git rev-parse
      vi.mocked(execa).mockResolvedValueOnce(execaResult({ stdout: '.git' }));

      // Mock git branch -vv returns empty
      vi.mocked(execa).mockResolvedValueOnce(execaResult({ stdout: '' }));

      const { executeBranch } = await import('../../../src/commands/git/branch/index.js');
      const result = await executeBranch({});

      expect(result.success).toBe(false);
    });

    it('should handle branches with deleted remote', async () => {
      // Mock git rev-parse
      vi.mocked(execa).mockResolvedValueOnce(execaResult({ stdout: '.git' }));

      // Mock git branch -vv with deleted remote branch
      vi.mocked(execa).mockResolvedValueOnce(
        execaResult({
          stdout:
            '* main abc123 [origin/main] Initial commit\n  stale def456 [origin/stale: gone] Old work',
        })
      );

      // Mock user cancels
      vi.mocked(select).mockResolvedValueOnce('cancel');

      const { executeBranch } = await import('../../../src/commands/git/branch/index.js');
      const result = await executeBranch({});

      expect(result.success).toBe(true);
      // Should detect deleted remote branch
      expect(ui.warn).toHaveBeenCalledWith(
        expect.stringContaining('branch(es) available for cleanup')
      );
    });

    it('should skip protected branches', async () => {
      // Mock git rev-parse
      vi.mocked(execa).mockResolvedValueOnce(execaResult({ stdout: '.git' }));

      // Mock git branch -vv with protected branches
      vi.mocked(execa).mockResolvedValueOnce(
        execaResult({
          stdout:
            '* main abc123 [origin/main] Initial\n  develop def456 Dev\n  staging ghi789 Stage',
        })
      );

      const { executeBranch } = await import('../../../src/commands/git/branch/index.js');
      const result = await executeBranch({});

      expect(result.success).toBe(true);
      // Protected branches should not be candidates for cleanup
      expect(ui.success).toHaveBeenCalledWith(
        expect.stringContaining('All branches are either protected')
      );
    });

    it('should handle force mode without confirmation', async () => {
      // Mock git rev-parse
      vi.mocked(execa).mockResolvedValueOnce(execaResult({ stdout: '.git' }));

      // Mock git branch -vv with untracked branch
      vi.mocked(execa).mockResolvedValueOnce(
        execaResult({
          stdout: '* main abc123 [origin/main] Initial\n  old-feature def456 Old',
        })
      );

      // Mock delete all action
      vi.mocked(select).mockResolvedValueOnce('delete_all');

      // Mock successful branch deletion
      vi.mocked(execa).mockResolvedValueOnce(execaResult({ stdout: '' }));

      const { executeBranch } = await import('../../../src/commands/git/branch/index.js');
      const result = await executeBranch({ force: true });

      expect(result.success).toBe(true);
      // Should not have been asked to confirm
      expect(select).toHaveBeenCalledTimes(1);
      expect(confirm).not.toHaveBeenCalled();
    });

    it('deletes an unmerged-looking branch only at the tip a merged PR proves', async () => {
      vi.mocked(execa).mockResolvedValueOnce(execaResult({ stdout: '.git' })); // rev-parse
      vi.mocked(execa).mockResolvedValueOnce(
        execaResult({ stdout: '* main abc123 [origin/main] Initial\n  old-feature def456 Old' })
      ); // branch -vv
      vi.mocked(select).mockResolvedValueOnce('delete_all');
      vi.mocked(confirm).mockResolvedValueOnce(true);
      vi.mocked(execa).mockRejectedValueOnce(new Error('not fully merged')); // branch -d
      vi.mocked(execa).mockResolvedValueOnce(execaResult({ stdout: '' })); // show-ref main
      vi.mocked(findMergeEvidence).mockResolvedValueOnce({
        merged: true,
        tip: 'd'.repeat(40),
        prUrl: 'https://github.com/o/r/pull/9',
      });

      const { executeBranch } = await import('../../../src/commands/git/branch/index.js');
      const result = await executeBranch({});

      expect(result.success).toBe(true);
      expect(findMergeEvidence).toHaveBeenCalledWith('old-feature', 'main', 'main');
      expect(deleteBranchAt).toHaveBeenCalledWith('old-feature', 'd'.repeat(40));
      expect(execa).not.toHaveBeenCalledWith('git', ['branch', '-D', 'old-feature']);
    });

    it('skips an unmerged branch without proof instead of force-deleting it', async () => {
      vi.mocked(execa).mockResolvedValueOnce(execaResult({ stdout: '.git' })); // rev-parse
      vi.mocked(execa).mockResolvedValueOnce(
        execaResult({ stdout: '* main abc123 [origin/main] Initial\n  old-feature def456 Old' })
      ); // branch -vv
      vi.mocked(select).mockResolvedValueOnce('delete_all');
      vi.mocked(confirm).mockResolvedValueOnce(true).mockResolvedValueOnce(false);
      vi.mocked(execa).mockRejectedValueOnce(new Error('not fully merged')); // branch -d
      vi.mocked(execa).mockResolvedValueOnce(execaResult({ stdout: '' })); // show-ref main
      vi.mocked(findMergeEvidence).mockResolvedValueOnce({ merged: null, tip: 'd'.repeat(40) });

      const { executeBranch } = await import('../../../src/commands/git/branch/index.js');
      const result = await executeBranch({});

      expect(result.success).toBe(true);
      expect(deleteBranchAt).not.toHaveBeenCalled();
      expect(execa).not.toHaveBeenCalledWith('git', ['branch', '-D', 'old-feature']);
      expect(ui.info).toHaveBeenCalledWith('Skipped branch "old-feature" (unmerged changes)');
    });
  });
});
