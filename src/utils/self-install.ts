import { mkdtemp, readdir, realpath, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execa } from 'execa';
import which from 'which';
import type { PackageManager } from '@/types/index.js';
import { logger } from '@/utils/logger.js';

export const SELF_PACKAGE_NAME = '@radkode/neo';

/** The package root of the running CLI: src/utils or dist/utils sit two levels below it. */
export const RUNNING_PACKAGE_ROOT = fileURLToPath(new URL('../../', import.meta.url));

export interface RunningInstall {
  manager: PackageManager;
  /** Real path of the installed @radkode/neo package directory. */
  packageRoot: string;
  /** npm only: the global prefix that owns this install. */
  prefix?: string;
}

export interface InstallCommand {
  command: string;
  args: string[];
}

const VERSION_PATTERN = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/;

async function exists(path: string): Promise<boolean> {
  try {
    await stat(path);
    return true;
  } catch {
    return false;
  }
}

async function realpathOrNull(path: string): Promise<string | null> {
  try {
    return await realpath(path);
  } catch {
    return null;
  }
}

/** Run fn from an empty directory so no caller lockfile, .npmrc or .yarnrc applies. */
export async function inNeutralDirectory<T>(fn: (cwd: string) => Promise<T>): Promise<T> {
  const cwd = await mkdtemp(join(tmpdir(), 'neo-update-'));
  try {
    return await fn(cwd);
  } finally {
    await rm(cwd, { recursive: true, force: true });
  }
}

async function managerOutput(command: string, args: string[], cwd: string): Promise<string | null> {
  if (!(await which(command, { nothrow: true }))) return null;
  try {
    const { stdout } = await execa(command, args, { cwd });
    const line = stdout.trim().split('\n').pop()?.trim();
    return line ? line : null;
  } catch (error: unknown) {
    logger.debug(`${command} ${args.join(' ')} failed: ${String(error)}`);
    return null;
  }
}

/** True when one of the candidate install paths resolves to the running package. */
async function resolvesTo(candidates: string[], realRoot: string): Promise<boolean> {
  for (const candidate of candidates) {
    if ((await realpathOrNull(candidate)) === realRoot) return true;
  }
  return false;
}

/**
 * pnpm <= 10 keeps globals in <dir>/node_modules and reports that as its root; pnpm 11 reports
 * <dir> and gives each global install its own <dir>/<id>/node_modules, linked into the store.
 */
async function isPnpmGlobal(realRoot: string, cwd: string): Promise<boolean> {
  const root = await managerOutput('pnpm', ['root', '-g'], cwd);
  if (!root) return false;
  const dir = basename(root) === 'node_modules' ? dirname(root) : root;
  let entries: string[];
  try {
    entries = await readdir(dir);
  } catch {
    return false;
  }
  return resolvesTo(
    [
      join(dir, 'node_modules', SELF_PACKAGE_NAME),
      ...entries.map((entry) => join(dir, entry, 'node_modules', SELF_PACKAGE_NAME)),
    ],
    realRoot
  );
}

async function isYarnGlobal(realRoot: string, cwd: string): Promise<boolean> {
  const dir = await managerOutput('yarn', ['global', 'dir'], cwd);
  return dir ? resolvesTo([join(dir, 'node_modules', SELF_PACKAGE_NAME)], realRoot) : false;
}

function isInstalledPackagePath(packageRoot: string): boolean {
  const scopeDir = dirname(packageRoot);
  return (
    basename(packageRoot) === 'neo' &&
    basename(scopeDir) === '@radkode' &&
    basename(dirname(scopeDir)) === 'node_modules'
  );
}

/** Tool managers that install with npm into a private prefix and track the version themselves. */
const MANAGED_INSTALL_PATTERNS = [
  /[\\/]mise[\\/]installs[\\/]npm-/,
  /[\\/]\.volta[\\/]tools[\\/]image[\\/]packages[\\/]/,
];

/** npm installs globals at <prefix>/lib/node_modules (POSIX) or <prefix>/node_modules (Windows). */
async function npmPrefixFor(packageRoot: string): Promise<string | null> {
  const nodeModules = dirname(dirname(packageRoot));
  const windows = process.platform === 'win32';
  const parent = dirname(nodeModules);
  if (!windows && basename(parent) !== 'lib') return null;
  const prefix = windows ? parent : dirname(parent);
  // A global install leaves a launcher in the prefix; a project dependency does not.
  const launcher = windows ? join(prefix, 'neo.cmd') : join(prefix, 'bin', 'neo');
  return (await exists(launcher)) ? prefix : null;
}

/**
 * Identify the global install that is running this CLI, so an update replaces it rather than
 * adding a second copy through whichever package manager the current directory happens to use.
 */
export async function resolveRunningInstall(
  packageRoot: string = RUNNING_PACKAGE_ROOT
): Promise<RunningInstall | null> {
  const realRoot = await realpathOrNull(packageRoot);
  // An installed copy lives at node_modules/@radkode/neo; a linked checkout does not.
  if (!realRoot || !isInstalledPackagePath(realRoot)) return null;
  if (MANAGED_INSTALL_PATTERNS.some((pattern) => pattern.test(realRoot))) return null;

  return inNeutralDirectory(async (cwd) => {
    if (await isPnpmGlobal(realRoot, cwd)) {
      return { manager: 'pnpm', packageRoot: realRoot };
    }

    if (await isYarnGlobal(realRoot, cwd)) {
      return { manager: 'yarn', packageRoot: realRoot };
    }

    const prefix = await npmPrefixFor(realRoot);
    if (prefix) {
      return { manager: 'npm', packageRoot: realRoot, prefix };
    }

    return null;
  });
}

/** The command that reinstalls this CLI, at exactly `version`, into the install that is running. */
export function buildInstallCommand(
  install: RunningInstall,
  version: string,
  force = false
): InstallCommand {
  if (!VERSION_PATTERN.test(version)) {
    throw new Error(`Refusing to install unexpected version ${JSON.stringify(version)}.`);
  }
  const spec = `${SELF_PACKAGE_NAME}@${version}`;

  switch (install.manager) {
    case 'pnpm':
      return { command: 'pnpm', args: ['add', '-g', spec, ...(force ? ['--force'] : [])] };
    case 'yarn':
      return { command: 'yarn', args: ['global', 'add', spec] };
    case 'npm': {
      if (!install.prefix) throw new Error('An npm install needs its global prefix.');
      return {
        command: 'npm',
        args: ['install', '-g', '--prefix', install.prefix, spec, ...(force ? ['--force'] : [])],
      };
    }
  }
}

export function formatInstallCommand({ command, args }: InstallCommand): string {
  return [command, ...args.map((arg) => (/[\s"']/.test(arg) ? JSON.stringify(arg) : arg))].join(
    ' '
  );
}

export interface PathCheck {
  /** Version reported by the first neo on PATH, or null when none runs. */
  version: string | null;
  /** Every neo launcher on PATH, first one first. */
  launchers: string[];
}

/** What a fresh shell will run when the user types `neo`. */
export async function checkNeoOnPath(): Promise<PathCheck> {
  // PATH often lists a directory twice; one launcher is not a second install.
  const launchers = [...new Set((await which('neo', { all: true, nothrow: true })) ?? [])];
  const first = launchers[0];
  if (!first) return { version: null, launchers };

  const version = await inNeutralDirectory(async (cwd) => {
    try {
      const { stdout } = await execa(first, ['--version'], { cwd });
      return stdout.trim().split('\n').pop()?.trim() || null;
    } catch (error: unknown) {
      logger.debug(`${first} --version failed: ${String(error)}`);
      return null;
    }
  });
  return { version, launchers };
}
