import { Command } from '@commander-js/extra-typings';
import { execa } from 'execa';
import { confirm as confirmPrompt } from '@inquirer/prompts';
import packageJson from '../../../package.json' with { type: 'json' };
import { logger } from '@/utils/logger.js';
import { ui } from '@/utils/ui.js';
import { validate } from '@/utils/validation.js';
import { updateOptionsSchema } from '@/types/schemas.js';
import type { UpdateOptions } from '@/types/schemas.js';
import { compareVersions, fetchLatestCliVersion } from '@/utils/update-check.js';
import { getRuntimeContext } from '@/utils/runtime-context.js';
import { emitJson } from '@/utils/output.js';
import { NonInteractiveError } from '@/utils/prompt.js';
import { CommandError, ErrorCategory } from '@/core/errors/index.js';
import { runAction } from '@/utils/run-action.js';
import {
  buildInstallCommand,
  checkNeoOnPath,
  formatInstallCommand,
  inNeutralDirectory,
  resolveRunningInstall,
  RUNNING_PACKAGE_ROOT,
} from '@/utils/self-install.js';
import type { InstallCommand } from '@/utils/self-install.js';

/**
 * Get the current version from package.json
 */
function getCurrentVersion(): string {
  try {
    return packageJson.version;
  } catch (error: unknown) {
    ui.error('Failed to read current version');
    throw error;
  }
}

/**
 * Fetch latest version from npm registry
 */
async function getLatestVersion(): Promise<string> {
  try {
    return await fetchLatestCliVersion();
  } catch (error: unknown) {
    ui.error('Failed to fetch latest version from npm registry');
    throw error;
  }
}

/**
 * Run the install into the directory this CLI is running from, from a neutral working
 * directory so the caller's lockfile and package-manager config cannot change the target.
 */
async function executeUpdate(install: InstallCommand): Promise<void> {
  // The child's stdout would otherwise pollute our JSON channel. Forward it
  // to our stderr so the human still sees install progress, but the data
  // channel stays clean. stderr is also captured so a failure can be classified.
  await inNeutralDirectory((cwd) =>
    execa(install.command, install.args, {
      cwd,
      stdin: 'ignore',
      stdout: process.stderr,
      stderr: ['pipe', 'inherit'],
    })
  );
}

export function createUpdateCommand(): Command {
  const command = new Command('update');

  command
    .description('Update Neo CLI to the latest version')
    .option('--check-only', 'only check for updates without installing')
    .option('--force', 'force update even if already on latest version')
    .action(
      runAction(async (options: unknown) => {
        const validatedOptions: UpdateOptions = validate(
          updateOptionsSchema,
          options,
          'update options'
        );

        const currentVersion = getCurrentVersion();
        logger.debug(`Current version: ${currentVersion}`);

        const spinner = ui.spinner('Checking for updates');
        spinner.start();

        let latestVersion: string;
        try {
          latestVersion = await getLatestVersion();
        } catch (error: unknown) {
          spinner.fail('Failed to check for updates');
          throw new CommandError('Could not connect to npm registry.', 'update', {
            code: 'UPDATE_REGISTRY_UNREACHABLE',
            category: ErrorCategory.NETWORK,
            suggestions: ['Check your internet connection, then rerun `neo update`'],
            ...(error instanceof Error ? { originalError: error } : {}),
          });
        }

        logger.debug(`Latest version: ${latestVersion}`);

        const comparison = compareVersions(latestVersion, currentVersion);

        if (comparison === 0) {
          spinner.succeed('You are already on the latest version!');
          ui.info(`Current version: ${currentVersion}`);

          if (!validatedOptions.force) {
            return;
          }

          ui.warn('--force flag detected, proceeding with reinstall');
        } else if (comparison < 0) {
          spinner.warn(
            `You are on a newer version (${currentVersion}) than the latest stable (${latestVersion})`
          );

          if (!validatedOptions.force && !validatedOptions.checkOnly) {
            const rtCtx = getRuntimeContext();
            if (rtCtx.nonInteractive || rtCtx.yes) {
              // Downgrading is potentially destructive; require explicit --force.
              throw new NonInteractiveError(
                `Downgrade from ${currentVersion} to ${latestVersion} requires explicit --force`,
                '--force'
              );
            }
            const shouldDowngrade = await confirmPrompt({
              message: 'Do you want to downgrade to the latest stable version?',
              default: false,
            });

            if (!shouldDowngrade) {
              ui.muted('Update cancelled');
              return;
            }
          } else if (!validatedOptions.force) {
            return;
          }
        } else {
          spinner.succeed('Update available!');
          ui.keyValue([
            ['Current version', currentVersion],
            ['Latest version', latestVersion],
          ]);
        }

        if (validatedOptions.checkOnly) {
          emitJson({
            ok: true,
            command: 'update',
            currentVersion,
            latestVersion,
            updateAvailable: comparison > 0,
          });
          if (comparison > 0) {
            ui.muted('Run neo update to install the latest version');
          }
          return;
        }

        const install = await resolveRunningInstall();
        if (!install) {
          throw new CommandError(
            'neo update can only replace a global npm, pnpm or Yarn install of neo.',
            'update',
            {
              code: 'UPDATE_UNKNOWN_INSTALL',
              category: ErrorCategory.CONFIGURATION,
              context: { packageRoot: RUNNING_PACKAGE_ROOT },
              suggestions: [
                `This neo runs from ${RUNNING_PACKAGE_ROOT}; update it the way it was installed`,
              ],
            }
          );
        }
        const installCommand = buildInstallCommand(
          install,
          latestVersion,
          validatedOptions.force || false
        );
        const installCmd = formatInstallCommand(installCommand);
        logger.debug(`Running install at ${install.packageRoot} (${install.manager})`);

        if (!validatedOptions.force && comparison !== 0) {
          const rtCtx = getRuntimeContext();
          let confirm: boolean;
          if (rtCtx.yes) {
            confirm = true;
          } else if (rtCtx.nonInteractive) {
            // Updating rewrites a global binary — require --yes/--force explicitly.
            throw new NonInteractiveError(
              `Update to ${latestVersion} requires confirmation`,
              '--yes'
            );
          } else {
            confirm = await confirmPrompt({
              message: `Update to version ${latestVersion}?`,
              default: true,
            });
          }

          if (!confirm) {
            ui.muted('Update cancelled');
            return;
          }
        }

        const { manager: packageManager } = install;
        const updateSpinner = ui.spinner(`Updating via ${packageManager}...`);
        updateSpinner.start();

        try {
          await executeUpdate(installCommand);
        } catch (error: unknown) {
          updateSpinner.fail('Update failed');

          const errorMessage = error instanceof Error ? error.message : String(error);
          const installerOutput = `${errorMessage}\n${String((error as { stderr?: unknown })?.stderr ?? '')}`;
          const cause = error instanceof Error ? { originalError: error } : {};

          if (/EACCES|permission denied/i.test(installerOutput)) {
            throw new CommandError('Permission denied.', 'update', {
              code: 'UPDATE_PERMISSION_DENIED',
              category: ErrorCategory.PERMISSION,
              context: { packageManager, packageRoot: install.packageRoot },
              suggestions: [
                packageManager === 'npm'
                  ? `Try running with sudo: sudo ${installCmd}`
                  : `Check that you own ${install.packageRoot}, then run: ${installCmd}`,
              ],
              ...cause,
            });
          }
          throw new CommandError(`Update failed: ${errorMessage}`, 'update', {
            code: 'UPDATE_INSTALL_FAILED',
            context: { packageManager, packageRoot: install.packageRoot },
            suggestions: [`Try updating manually: ${installCmd}`],
            ...cause,
          });
        }

        updateSpinner.succeed(`Successfully updated to version ${latestVersion}!`);

        const onPath = await checkNeoOnPath();
        const pathUpdated = onPath.version === latestVersion;
        if (!pathUpdated) {
          const [first, ...others] = onPath.launchers;
          ui.warn(
            first
              ? `The neo on your PATH (${first}) reports ${onPath.version ?? 'no version'}, not ${latestVersion}`
              : 'No neo found on your PATH'
          );
          if (others.length > 0) {
            ui.muted(`Other neo launchers on your PATH: ${others.join(', ')}`);
          }
        }

        emitJson({
          ok: true,
          command: 'update',
          from: currentVersion,
          to: latestVersion,
          packageManager,
          packageRoot: install.packageRoot,
          pathVersion: onPath.version,
          pathUpdated,
        });
      })
    );

  return command;
}
