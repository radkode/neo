import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { mockProcessExit, createSpinnerMock, execaResult } from '../utils/test-helpers.js';
import { buildRuntimeContext, setRuntimeContext } from '@/utils/runtime-context.js';

// Mock all dependencies
vi.mock('execa', () => ({
  execa: vi.fn(),
}));

vi.mock('@inquirer/prompts', () => ({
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
    spinner: vi.fn(() => ({ ...createSpinnerMock(), warn: vi.fn() })),
    newline: vi.fn(),
    plain: vi.fn(),
  },
}));

vi.mock('@/utils/validation.js', () => ({
  validate: vi.fn((_schema, value) => value),
  isValidationError: vi.fn().mockReturnValue(false),
}));

vi.mock('@/utils/update-check.js', () => ({
  fetchLatestCliVersion: vi.fn(),
  compareVersions: vi.fn(),
}));

vi.mock('@/utils/self-install.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/utils/self-install.js')>()),
  resolveRunningInstall: vi.fn(),
  checkNeoOnPath: vi.fn(),
  inNeutralDirectory: vi.fn((fn: (cwd: string) => Promise<unknown>) => fn(NEUTRAL_CWD)),
}));

const NEUTRAL_CWD = '/tmp/neo-update-neutral';
const NPM_INSTALL = {
  manager: 'npm' as const,
  packageRoot: '/usr/local/lib/node_modules/@radkode/neo',
  prefix: '/usr/local',
};
const PNPM_INSTALL = {
  manager: 'pnpm' as const,
  packageRoot:
    '/home/u/.local/share/pnpm/store/v11/links/@radkode/neo/1.0.0/h/node_modules/@radkode/neo',
};
const YARN_INSTALL = {
  manager: 'yarn' as const,
  packageRoot: '/home/u/.config/yarn/global/node_modules/@radkode/neo',
};

import { execa } from 'execa';
import { confirm } from '@inquirer/prompts';
import { ui } from '@/utils/ui.js';
import { fetchLatestCliVersion, compareVersions } from '@/utils/update-check.js';
import { checkNeoOnPath, resolveRunningInstall } from '@/utils/self-install.js';

const installOptions = {
  cwd: NEUTRAL_CWD,
  stdin: 'ignore',
  stdout: process.stderr,
  stderr: ['pipe', 'inherit'],
};

describe('createUpdateCommand', () => {
  let exitMock: ReturnType<typeof mockProcessExit>;

  beforeEach(() => {
    vi.clearAllMocks();
    exitMock = mockProcessExit();
    setRuntimeContext(buildRuntimeContext());
    vi.mocked(resolveRunningInstall).mockResolvedValue(NPM_INSTALL);
    vi.mocked(checkNeoOnPath).mockResolvedValue({
      version: '2.0.0',
      launchers: ['/usr/local/bin/neo'],
    });
  });

  afterEach(() => {
    exitMock.mockRestore();
    setRuntimeContext(buildRuntimeContext());
  });

  describe('command structure', () => {
    it('should create update command with correct name', async () => {
      const { createUpdateCommand } = await import('../../src/commands/update/index.js');
      const command = createUpdateCommand();

      expect(command.name()).toBe('update');
    });

    it('should have description', async () => {
      const { createUpdateCommand } = await import('../../src/commands/update/index.js');
      const command = createUpdateCommand();

      expect(command.description()).toBe('Update Neo CLI to the latest version');
    });

    it('should have --check-only option', async () => {
      const { createUpdateCommand } = await import('../../src/commands/update/index.js');
      const command = createUpdateCommand();
      const helpText = command.helpInformation();

      expect(helpText).toContain('--check-only');
    });

    it('should have --force option', async () => {
      const { createUpdateCommand } = await import('../../src/commands/update/index.js');
      const command = createUpdateCommand();
      const helpText = command.helpInformation();

      expect(helpText).toContain('--force');
    });
  });

  describe('update check', () => {
    it('should show message when already on latest version', async () => {
      vi.mocked(fetchLatestCliVersion).mockResolvedValue('1.0.0');
      vi.mocked(compareVersions).mockReturnValue(0);

      const { createUpdateCommand } = await import('../../src/commands/update/index.js');
      const command = createUpdateCommand();

      await command.parseAsync([], { from: 'user' });

      expect(ui.info).toHaveBeenCalledWith(expect.stringContaining('Current version'));
    });

    it('should show update available when newer version exists', async () => {
      vi.mocked(fetchLatestCliVersion).mockResolvedValue('2.0.0');
      vi.mocked(compareVersions).mockReturnValue(1);
      vi.mocked(confirm).mockResolvedValue(false);

      const { createUpdateCommand } = await import('../../src/commands/update/index.js');
      const command = createUpdateCommand();

      await command.parseAsync([], { from: 'user' });

      expect(ui.keyValue).toHaveBeenCalled();
    });

    it('should not update when user cancels', async () => {
      vi.mocked(fetchLatestCliVersion).mockResolvedValue('2.0.0');
      vi.mocked(compareVersions).mockReturnValue(1);
      vi.mocked(confirm).mockResolvedValue(false);

      const { createUpdateCommand } = await import('../../src/commands/update/index.js');
      const command = createUpdateCommand();

      await command.parseAsync([], { from: 'user' });

      expect(ui.muted).toHaveBeenCalledWith('Update cancelled');
    });

    it('should only check without updating with --check-only', async () => {
      vi.mocked(fetchLatestCliVersion).mockResolvedValue('2.0.0');
      vi.mocked(compareVersions).mockReturnValue(1);

      const { createUpdateCommand } = await import('../../src/commands/update/index.js');
      const command = createUpdateCommand();

      await command.parseAsync(['--check-only'], { from: 'user' });

      expect(ui.muted).toHaveBeenCalledWith(expect.stringContaining('Run neo update'));
      expect(execa).not.toHaveBeenCalledWith(expect.anything(), expect.arrayContaining(['add']));
    });

    it('should handle network error gracefully', async () => {
      vi.mocked(fetchLatestCliVersion).mockRejectedValue(new Error('Network error'));

      const { createUpdateCommand } = await import('../../src/commands/update/index.js');
      const command = createUpdateCommand();

      await command.parseAsync([], { from: 'user' });

      expect(ui.error).toHaveBeenCalledWith(expect.stringContaining('npm registry'));
      expect(exitMock).toHaveBeenCalledWith(1);
    });
  });

  describe('update execution', () => {
    async function runUpdate(args: string[] = []) {
      const { createUpdateCommand } = await import('../../src/commands/update/index.js');
      await createUpdateCommand().parseAsync(args, { from: 'user' });
    }

    beforeEach(() => {
      vi.mocked(fetchLatestCliVersion).mockResolvedValue('2.0.0');
      vi.mocked(compareVersions).mockReturnValue(1);
      vi.mocked(confirm).mockResolvedValue(true);
    });

    it('updates a pnpm install with pnpm, whatever lockfile the current directory has', async () => {
      vi.mocked(resolveRunningInstall).mockResolvedValue(PNPM_INSTALL);
      vi.mocked(execa).mockResolvedValueOnce(execaResult({}));

      await runUpdate();

      expect(execa).toHaveBeenCalledTimes(1);
      expect(execa).toHaveBeenCalledWith(
        'pnpm',
        ['add', '-g', '@radkode/neo@2.0.0'],
        installOptions
      );
    });

    it('updates a Yarn global install with yarn global add', async () => {
      vi.mocked(resolveRunningInstall).mockResolvedValue(YARN_INSTALL);
      vi.mocked(execa).mockResolvedValueOnce(execaResult({}));

      await runUpdate();

      expect(execa).toHaveBeenCalledWith(
        'yarn',
        ['global', 'add', '@radkode/neo@2.0.0'],
        installOptions
      );
    });

    it('updates an npm install into the prefix it runs from', async () => {
      vi.mocked(execa).mockResolvedValueOnce(execaResult({}));

      await runUpdate();

      expect(execa).toHaveBeenCalledWith(
        'npm',
        ['install', '-g', '--prefix', '/usr/local', '@radkode/neo@2.0.0'],
        installOptions
      );
    });

    it('refuses to install anything when neo is not a recognised global install', async () => {
      vi.mocked(resolveRunningInstall).mockResolvedValue(null);

      await runUpdate();

      expect(execa).not.toHaveBeenCalled();
      expect(confirm).not.toHaveBeenCalled();
      expect(ui.error).toHaveBeenCalledWith(
        expect.stringContaining('only replace a global npm, pnpm or Yarn install')
      );
      expect(exitMock).toHaveBeenCalledWith(1);
    });

    it('should force reinstall with --force flag', async () => {
      vi.mocked(fetchLatestCliVersion).mockResolvedValue('1.0.0');
      vi.mocked(compareVersions).mockReturnValue(0);
      vi.mocked(checkNeoOnPath).mockResolvedValue({ version: '1.0.0', launchers: [] });
      vi.mocked(execa).mockResolvedValueOnce(execaResult({}));

      await runUpdate(['--force']);

      expect(ui.warn).toHaveBeenCalledWith(expect.stringContaining('--force'));
      expect(execa).toHaveBeenCalledWith(
        'npm',
        ['install', '-g', '--prefix', '/usr/local', '@radkode/neo@1.0.0', '--force'],
        installOptions
      );
    });

    it('warns and lists the other launchers when the neo on PATH is still old', async () => {
      vi.mocked(execa).mockResolvedValueOnce(execaResult({}));
      vi.mocked(checkNeoOnPath).mockResolvedValue({
        version: '1.13.1',
        launchers: ['/home/u/.local/share/pnpm/neo', '/usr/local/bin/neo'],
      });

      await runUpdate();

      expect(ui.warn).toHaveBeenCalledWith(
        'The neo on your PATH (/home/u/.local/share/pnpm/neo) reports 1.13.1, not 2.0.0'
      );
      expect(ui.muted).toHaveBeenCalledWith('Other neo launchers on your PATH: /usr/local/bin/neo');
      expect(exitMock).not.toHaveBeenCalled();
    });

    it('does not warn when the neo on PATH reports the new version', async () => {
      vi.mocked(execa).mockResolvedValueOnce(execaResult({}));

      await runUpdate();

      expect(ui.warn).not.toHaveBeenCalled();
    });

    it('should handle permission errors', async () => {
      vi.mocked(execa).mockRejectedValueOnce(new Error('EACCES: permission denied'));

      await runUpdate();

      expect(ui.error).toHaveBeenCalledWith(expect.stringContaining('Permission denied'));
      expect(checkNeoOnPath).not.toHaveBeenCalled();
      expect(exitMock).toHaveBeenCalledWith(1);
    });

    it('should handle generic update errors', async () => {
      vi.mocked(execa).mockRejectedValueOnce(new Error('Network timeout'));

      await runUpdate();

      expect(ui.error).toHaveBeenCalledWith(expect.stringContaining('Update failed'));
      expect(exitMock).toHaveBeenCalledWith(1);
    });
  });

  describe('downgrade handling', () => {
    it('should handle being on newer version with check-only', async () => {
      vi.mocked(fetchLatestCliVersion).mockResolvedValue('0.9.0');
      vi.mocked(compareVersions).mockReturnValue(-1);

      const { createUpdateCommand } = await import('../../src/commands/update/index.js');
      const command = createUpdateCommand();

      await command.parseAsync(['--check-only'], { from: 'user' });

      // With check-only, no prompts should happen when on newer version
      expect(confirm).not.toHaveBeenCalled();
    });

    it('should exit 2 when a downgrade needs --force in non-interactive mode', async () => {
      vi.mocked(fetchLatestCliVersion).mockResolvedValue('0.9.0');
      vi.mocked(compareVersions).mockReturnValue(-1);
      setRuntimeContext(buildRuntimeContext({ nonInteractive: true }));

      const { createUpdateCommand } = await import('../../src/commands/update/index.js');
      const command = createUpdateCommand();

      await command.parseAsync([], { from: 'user' });

      expect(confirm).not.toHaveBeenCalled();
      expect(execa).not.toHaveBeenCalled();
      expect(exitMock).toHaveBeenNthCalledWith(1, 2);
      expect(ui.error).toHaveBeenCalledWith(
        expect.stringContaining('requires explicit --force". Pass --force to bypass.')
      );
    });

    it('should exit 2 when a downgrade is requested with --yes but no --force', async () => {
      vi.mocked(fetchLatestCliVersion).mockResolvedValue('0.9.0');
      vi.mocked(compareVersions).mockReturnValue(-1);
      setRuntimeContext(buildRuntimeContext({ yes: true }));

      const { createUpdateCommand } = await import('../../src/commands/update/index.js');
      const command = createUpdateCommand();

      await command.parseAsync([], { from: 'user' });

      expect(confirm).not.toHaveBeenCalled();
      expect(execa).not.toHaveBeenCalled();
      expect(exitMock).toHaveBeenNthCalledWith(1, 2);
    });

    it('should serialize the downgrade refusal with flag --force in json mode', async () => {
      vi.mocked(fetchLatestCliVersion).mockResolvedValue('0.9.0');
      vi.mocked(compareVersions).mockReturnValue(-1);
      setRuntimeContext(buildRuntimeContext({ json: true }));
      const stdoutWriteSpy = vi.spyOn(process.stdout, 'write').mockImplementation(() => true);

      try {
        const { createUpdateCommand } = await import('../../src/commands/update/index.js');
        const command = createUpdateCommand();

        await command.parseAsync([], { from: 'user' });

        expect(exitMock).toHaveBeenNthCalledWith(1, 2);
        expect(JSON.parse(String(stdoutWriteSpy.mock.calls[0]?.[0]))).toEqual({
          error: {
            code: 'NEO_NON_INTERACTIVE',
            message: expect.stringContaining('Interactive prompt required in non-interactive mode'),
            flag: '--force',
            prompt: expect.stringContaining('to 0.9.0 requires explicit --force'),
          },
        });
      } finally {
        stdoutWriteSpy.mockRestore();
      }
    });

    it('should downgrade without prompting when --force is passed in non-interactive mode', async () => {
      vi.mocked(fetchLatestCliVersion).mockResolvedValue('0.9.0');
      vi.mocked(compareVersions).mockReturnValue(-1);
      setRuntimeContext(buildRuntimeContext({ nonInteractive: true }));
      vi.mocked(execa).mockResolvedValueOnce(execaResult({}));

      const { createUpdateCommand } = await import('../../src/commands/update/index.js');
      const command = createUpdateCommand();

      await command.parseAsync(['--force'], { from: 'user' });

      expect(confirm).not.toHaveBeenCalled();
      expect(exitMock).not.toHaveBeenCalled();
      expect(execa).toHaveBeenCalledWith(
        'npm',
        ['install', '-g', '--prefix', '/usr/local', '@radkode/neo@0.9.0', '--force'],
        installOptions
      );
    });
  });

  describe('non-interactive update confirmation', () => {
    it('should exit 2 when an update needs --yes in non-interactive mode', async () => {
      vi.mocked(fetchLatestCliVersion).mockResolvedValue('2.0.0');
      vi.mocked(compareVersions).mockReturnValue(1);
      setRuntimeContext(buildRuntimeContext({ nonInteractive: true }));

      const { createUpdateCommand } = await import('../../src/commands/update/index.js');
      const command = createUpdateCommand();

      await command.parseAsync([], { from: 'user' });

      expect(confirm).not.toHaveBeenCalled();
      expect(execa).not.toHaveBeenCalled();
      expect(exitMock).toHaveBeenNthCalledWith(1, 2);
      expect(ui.error).toHaveBeenCalledWith(
        expect.stringContaining('Update to 2.0.0 requires confirmation". Pass --yes to bypass.')
      );
    });

    it('should serialize the confirmation refusal with flag --yes in json mode', async () => {
      vi.mocked(fetchLatestCliVersion).mockResolvedValue('2.0.0');
      vi.mocked(compareVersions).mockReturnValue(1);
      setRuntimeContext(buildRuntimeContext({ json: true }));
      const stdoutWriteSpy = vi.spyOn(process.stdout, 'write').mockImplementation(() => true);

      try {
        const { createUpdateCommand } = await import('../../src/commands/update/index.js');
        const command = createUpdateCommand();

        await command.parseAsync([], { from: 'user' });

        expect(exitMock).toHaveBeenNthCalledWith(1, 2);
        expect(JSON.parse(String(stdoutWriteSpy.mock.calls[0]?.[0]))).toEqual({
          error: {
            code: 'NEO_NON_INTERACTIVE',
            message: expect.stringContaining('Pass --yes to bypass.'),
            flag: '--yes',
            prompt: 'Update to 2.0.0 requires confirmation',
          },
        });
      } finally {
        stdoutWriteSpy.mockRestore();
      }
    });

    it('should install without prompting when --yes wins over non-interactive', async () => {
      vi.mocked(fetchLatestCliVersion).mockResolvedValue('2.0.0');
      vi.mocked(compareVersions).mockReturnValue(1);
      setRuntimeContext(buildRuntimeContext({ nonInteractive: true, yes: true }));
      vi.mocked(execa).mockResolvedValueOnce(execaResult({}));

      const { createUpdateCommand } = await import('../../src/commands/update/index.js');
      const command = createUpdateCommand();

      await command.parseAsync([], { from: 'user' });

      expect(confirm).not.toHaveBeenCalled();
      expect(exitMock).not.toHaveBeenCalled();
      expect(execa).toHaveBeenCalledWith(
        'npm',
        ['install', '-g', '--prefix', '/usr/local', '@radkode/neo@2.0.0'],
        installOptions
      );
    });
  });

  describe('structured error payloads', () => {
    it('should emit UPDATE_REGISTRY_UNREACHABLE when the registry lookup fails', async () => {
      vi.mocked(fetchLatestCliVersion).mockRejectedValue(new Error('Network error'));
      setRuntimeContext(buildRuntimeContext({ json: true }));
      const stdoutWriteSpy = vi.spyOn(process.stdout, 'write').mockImplementation(() => true);

      try {
        const { createUpdateCommand } = await import('../../src/commands/update/index.js');
        const command = createUpdateCommand();

        await command.parseAsync([], { from: 'user' });

        expect(exitMock).toHaveBeenCalledWith(1);
        expect(JSON.parse(String(stdoutWriteSpy.mock.calls[0]?.[0]))).toEqual({
          error: {
            code: 'UPDATE_REGISTRY_UNREACHABLE',
            message: 'Could not connect to npm registry.',
            category: 'NETWORK',
            severity: 'medium',
            suggestions: ['Check your internet connection, then rerun `neo update`'],
          },
        });
      } finally {
        stdoutWriteSpy.mockRestore();
      }
    });

    it('should emit UPDATE_PERMISSION_DENIED when the installer hits EACCES', async () => {
      vi.mocked(fetchLatestCliVersion).mockResolvedValue('2.0.0');
      vi.mocked(compareVersions).mockReturnValue(1);
      setRuntimeContext(buildRuntimeContext({ json: true, yes: true }));
      vi.mocked(execa).mockRejectedValueOnce(new Error('EACCES: permission denied'));
      const stdoutWriteSpy = vi.spyOn(process.stdout, 'write').mockImplementation(() => true);

      try {
        const { createUpdateCommand } = await import('../../src/commands/update/index.js');
        const command = createUpdateCommand();

        await command.parseAsync([], { from: 'user' });

        expect(exitMock).toHaveBeenCalledWith(1);
        expect(JSON.parse(String(stdoutWriteSpy.mock.calls[0]?.[0]))).toEqual({
          error: {
            code: 'UPDATE_PERMISSION_DENIED',
            message: 'Permission denied.',
            category: 'PERMISSION',
            severity: 'medium',
            suggestions: [
              'Try running with sudo: sudo npm install -g --prefix /usr/local @radkode/neo@2.0.0',
            ],
            context: { packageManager: 'npm', packageRoot: NPM_INSTALL.packageRoot },
          },
        });
      } finally {
        stdoutWriteSpy.mockRestore();
      }
    });

    it('should classify an installer EACCES from its captured stderr and advise pnpm users without sudo', async () => {
      vi.mocked(fetchLatestCliVersion).mockResolvedValue('2.0.0');
      vi.mocked(compareVersions).mockReturnValue(1);
      vi.mocked(resolveRunningInstall).mockResolvedValue(PNPM_INSTALL);
      setRuntimeContext(buildRuntimeContext({ json: true, yes: true }));
      // A real installer failure: the message names only the command; the cause is on stderr.
      vi.mocked(execa).mockRejectedValueOnce(
        Object.assign(
          new Error('Command failed with exit code 1: pnpm add -g @radkode/neo@2.0.0'),
          {
            stderr: 'ERR_PNPM_EACCES  EACCES: permission denied, mkdir',
          }
        )
      );
      const stdoutWriteSpy = vi.spyOn(process.stdout, 'write').mockImplementation(() => true);

      try {
        const { createUpdateCommand } = await import('../../src/commands/update/index.js');
        await createUpdateCommand().parseAsync([], { from: 'user' });

        expect(JSON.parse(String(stdoutWriteSpy.mock.calls[0]?.[0]))).toMatchObject({
          error: {
            code: 'UPDATE_PERMISSION_DENIED',
            suggestions: [
              `Check that you own ${PNPM_INSTALL.packageRoot}, then run: pnpm add -g @radkode/neo@2.0.0`,
            ],
          },
        });
      } finally {
        stdoutWriteSpy.mockRestore();
      }
    });

    it('should emit UPDATE_INSTALL_FAILED when the installer fails for any other reason', async () => {
      vi.mocked(fetchLatestCliVersion).mockResolvedValue('2.0.0');
      vi.mocked(compareVersions).mockReturnValue(1);
      setRuntimeContext(buildRuntimeContext({ json: true, yes: true }));
      vi.mocked(resolveRunningInstall).mockResolvedValue(PNPM_INSTALL);
      vi.mocked(execa).mockRejectedValueOnce(new Error('Network timeout'));
      const stdoutWriteSpy = vi.spyOn(process.stdout, 'write').mockImplementation(() => true);

      try {
        const { createUpdateCommand } = await import('../../src/commands/update/index.js');
        const command = createUpdateCommand();

        await command.parseAsync([], { from: 'user' });

        expect(exitMock).toHaveBeenCalledWith(1);
        expect(JSON.parse(String(stdoutWriteSpy.mock.calls[0]?.[0]))).toEqual({
          error: {
            code: 'UPDATE_INSTALL_FAILED',
            message: 'Update failed: Network timeout',
            category: 'COMMAND',
            severity: 'medium',
            suggestions: ['Try updating manually: pnpm add -g @radkode/neo@2.0.0'],
            context: { packageManager: 'pnpm', packageRoot: PNPM_INSTALL.packageRoot },
          },
        });
      } finally {
        stdoutWriteSpy.mockRestore();
      }
    });

    it('should emit UPDATE_UNKNOWN_INSTALL when neo is not a global install', async () => {
      vi.mocked(fetchLatestCliVersion).mockResolvedValue('2.0.0');
      vi.mocked(compareVersions).mockReturnValue(1);
      vi.mocked(resolveRunningInstall).mockResolvedValue(null);
      setRuntimeContext(buildRuntimeContext({ json: true, yes: true }));
      const stdoutWriteSpy = vi.spyOn(process.stdout, 'write').mockImplementation(() => true);

      try {
        const { createUpdateCommand } = await import('../../src/commands/update/index.js');
        await createUpdateCommand().parseAsync([], { from: 'user' });

        expect(exitMock).toHaveBeenCalledWith(1);
        expect(execa).not.toHaveBeenCalled();
        expect(JSON.parse(String(stdoutWriteSpy.mock.calls[0]?.[0]))).toMatchObject({
          error: { code: 'UPDATE_UNKNOWN_INSTALL', category: 'CONFIGURATION' },
        });
      } finally {
        stdoutWriteSpy.mockRestore();
      }
    });

    it('should report the install it updated and whether PATH picked it up', async () => {
      vi.mocked(fetchLatestCliVersion).mockResolvedValue('2.0.0');
      vi.mocked(compareVersions).mockReturnValue(1);
      vi.mocked(execa).mockResolvedValueOnce(execaResult({}));
      vi.mocked(checkNeoOnPath).mockResolvedValue({ version: '1.0.0', launchers: ['/a/neo'] });
      setRuntimeContext(buildRuntimeContext({ json: true, yes: true }));
      const stdoutWriteSpy = vi.spyOn(process.stdout, 'write').mockImplementation(() => true);

      try {
        const { createUpdateCommand } = await import('../../src/commands/update/index.js');
        await createUpdateCommand().parseAsync([], { from: 'user' });

        expect(JSON.parse(String(stdoutWriteSpy.mock.calls[0]?.[0]))).toEqual({
          ok: true,
          command: 'update',
          from: expect.any(String),
          to: '2.0.0',
          packageManager: 'npm',
          packageRoot: NPM_INSTALL.packageRoot,
          pathVersion: '1.0.0',
          pathUpdated: false,
        });
      } finally {
        stdoutWriteSpy.mockRestore();
      }
    });
  });
});
