import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mkdir, mkdtemp, realpath, rm, symlink, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

vi.mock('execa', () => ({ execa: vi.fn() }));
vi.mock('which', () => ({ default: vi.fn() }));

import { execa } from 'execa';
import which from 'which';
import {
  buildInstallCommand,
  checkNeoOnPath,
  formatInstallCommand,
  resolveRunningInstall,
} from '@/utils/self-install.js';

const PKG = ['node_modules', '@radkode', 'neo'];
let root: string;

async function makePackage(...segments: string[]): Promise<string> {
  const dir = join(root, ...segments);
  await mkdir(dir, { recursive: true });
  await writeFile(join(dir, 'package.json'), '{"name":"@radkode/neo"}');
  return dir;
}

async function link(target: string, ...segments: string[]): Promise<string> {
  const path = join(root, ...segments);
  await mkdir(dirname(path), { recursive: true });
  await symlink(target, path, 'dir');
  return path;
}

const QUERIES: Record<string, string> = { pnpm: 'pnpm root -g', yarn: 'yarn global dir' };

/** Answer each manager's global-dir query; managers left out are not on PATH. */
function managers(outputs: Record<string, string>) {
  vi.mocked(which).mockImplementation((async (cmd: string) =>
    cmd in outputs ? `/bin/${cmd}` : null) as never);
  vi.mocked(execa).mockImplementation((async (cmd: string, args: string[]) => {
    if ([cmd, ...args].join(' ') !== QUERIES[cmd]) throw new Error(`unexpected ${cmd} ${args}`);
    return { stdout: outputs[cmd] ?? '' };
  }) as never);
}

beforeEach(async () => {
  vi.clearAllMocks();
  root = await realpath(await mkdtemp(join(tmpdir(), 'neo-self-install-')));
});

afterEach(async () => {
  await rm(root, { recursive: true, force: true });
});

describe('resolveRunningInstall', () => {
  it('recognises a pnpm 11 global install, which links into the store', async () => {
    const real = await makePackage('pnpm', 'store', 'v11', 'links', 'h1', ...PKG);
    await link(real, 'pnpm', 'global', 'v11', 'a1b2', ...PKG);
    await mkdir(join(root, 'pnpm', 'global', 'v11', 'other'), { recursive: true });
    managers({ pnpm: `[WARN] noise\n${join(root, 'pnpm', 'global', 'v11')}` });

    await expect(resolveRunningInstall(real)).resolves.toEqual({
      manager: 'pnpm',
      packageRoot: real,
    });
  });

  it('recognises a pnpm 10 global install under <dir>/node_modules', async () => {
    const real = await makePackage('pnpm', 'global', '5', '.pnpm', 'neo@1', ...PKG);
    await link(real, 'pnpm', 'global', '5', ...PKG);
    managers({ pnpm: join(root, 'pnpm', 'global', '5', 'node_modules') });

    await expect(resolveRunningInstall(real)).resolves.toMatchObject({ manager: 'pnpm' });
  });

  it('does not claim a store copy that pnpm global no longer points at', async () => {
    const running = await makePackage('pnpm', 'store', 'v11', 'links', 'old', ...PKG);
    const current = await makePackage('pnpm', 'store', 'v11', 'links', 'new', ...PKG);
    await link(current, 'pnpm', 'global', 'v11', 'a1b2', ...PKG);
    managers({ pnpm: join(root, 'pnpm', 'global', 'v11') });

    await expect(resolveRunningInstall(running)).resolves.toBeNull();
  });

  it('does not treat a pnpm-linked development checkout as a global install', async () => {
    const checkout = await makePackage('src', 'neo');
    await link(checkout, 'pnpm', 'global', 'v11', 'dev', ...PKG);
    managers({ pnpm: join(root, 'pnpm', 'global', 'v11') });

    await expect(resolveRunningInstall(checkout)).resolves.toBeNull();
  });

  it('recognises a Yarn classic global install', async () => {
    const real = await makePackage('yarn', 'global', ...PKG);
    managers({ yarn: join(root, 'yarn', 'global') });

    await expect(resolveRunningInstall(real)).resolves.toEqual({
      manager: 'yarn',
      packageRoot: real,
    });
  });

  it.skipIf(process.platform === 'win32')(
    'recognises an npm global install and returns the prefix that owns it',
    async () => {
      const real = await makePackage('nvm', 'v24', 'lib', ...PKG);
      await mkdir(join(root, 'nvm', 'v24', 'bin'));
      await writeFile(join(root, 'nvm', 'v24', 'bin', 'neo'), '');
      // pnpm is installed but does not own this copy.
      await mkdir(join(root, 'pnpm', 'global', 'v11'), { recursive: true });
      managers({ pnpm: join(root, 'pnpm', 'global', 'v11') });

      await expect(resolveRunningInstall(real)).resolves.toEqual({
        manager: 'npm',
        packageRoot: real,
        prefix: join(root, 'nvm', 'v24'),
      });
    }
  );

  it.skipIf(process.platform === 'win32')(
    'refuses a project dependency that has no global launcher',
    async () => {
      const real = await makePackage('project', 'lib', ...PKG);
      managers({});

      await expect(resolveRunningInstall(real)).resolves.toBeNull();
    }
  );

  it.each([
    ['mise', ['mise', 'installs', 'npm-radkode-neo', '1.13.1', 'lib']],
    ['Volta', ['.volta', 'tools', 'image', 'packages', '@radkode', 'neo', 'lib']],
  ])('leaves a %s-managed npm prefix to that tool', async (_tool, segments) => {
    const real = await makePackage(...segments, ...PKG);
    await mkdir(join(root, ...segments.slice(0, -1), 'bin'), { recursive: true });
    await writeFile(join(root, ...segments.slice(0, -1), 'bin', 'neo'), '');
    managers({});

    await expect(resolveRunningInstall(real)).resolves.toBeNull();
  });

  it('returns null when the package root does not exist', async () => {
    managers({});
    await expect(resolveRunningInstall(join(root, 'missing'))).resolves.toBeNull();
  });

  it('asks package managers from an empty directory and removes it afterwards', async () => {
    const real = await makePackage('elsewhere', ...PKG);
    managers({ pnpm: join(root, 'pnpm', 'global', 'v11'), yarn: join(root, 'yarn') });

    await resolveRunningInstall(real);

    const cwds = (
      vi.mocked(execa).mock.calls as unknown as [string, string[], { cwd: string }][]
    ).map(([, , options]) => options.cwd);
    expect(cwds).toHaveLength(2);
    for (const cwd of cwds) {
      expect(cwd).not.toBe(process.cwd());
      expect(existsSync(cwd)).toBe(false);
    }
  });
});

describe('buildInstallCommand', () => {
  const npm = {
    manager: 'npm' as const,
    packageRoot: '/p/lib/node_modules/@radkode/neo',
    prefix: '/p',
  };

  it('installs the exact version into the running npm prefix', () => {
    expect(buildInstallCommand(npm, '1.14.1', true)).toEqual({
      command: 'npm',
      args: ['install', '-g', '--prefix', '/p', '@radkode/neo@1.14.1', '--force'],
    });
  });

  it('uses pnpm add -g and yarn global add for those installs', () => {
    expect(buildInstallCommand({ manager: 'pnpm', packageRoot: '/x' }, '2.0.0-beta.1')).toEqual({
      command: 'pnpm',
      args: ['add', '-g', '@radkode/neo@2.0.0-beta.1'],
    });
    expect(buildInstallCommand({ manager: 'yarn', packageRoot: '/x' }, '2.0.0')).toEqual({
      command: 'yarn',
      args: ['global', 'add', '@radkode/neo@2.0.0'],
    });
  });

  it.each(['latest', '1.0', 'file:../evil', '1.0.0 --registry=http://x', ''])(
    'refuses the version %j',
    (version) => {
      expect(() => buildInstallCommand(npm, version)).toThrow('unexpected version');
    }
  );

  it('quotes arguments with spaces when printing the command', () => {
    expect(
      formatInstallCommand(buildInstallCommand({ ...npm, prefix: '/Program Files/node' }, '1.0.0'))
    ).toBe('npm install -g --prefix "/Program Files/node" @radkode/neo@1.0.0');
  });
});

describe('checkNeoOnPath', () => {
  it('reports the version of the first neo on PATH and every launcher', async () => {
    vi.mocked(which).mockResolvedValue(['/a/neo', '/b/neo'] as never);
    vi.mocked(execa).mockResolvedValue({ stdout: '1.14.1\n' } as never);

    await expect(checkNeoOnPath()).resolves.toEqual({
      version: '1.14.1',
      launchers: ['/a/neo', '/b/neo'],
    });
    expect(execa).toHaveBeenCalledWith('/a/neo', ['--version'], expect.any(Object));
  });

  it('lists a launcher once when PATH repeats its directory', async () => {
    vi.mocked(which).mockResolvedValue(['/a/neo', '/a/neo', '/b/neo'] as never);
    vi.mocked(execa).mockResolvedValue({ stdout: '1.0.0' } as never);

    await expect(checkNeoOnPath()).resolves.toMatchObject({ launchers: ['/a/neo', '/b/neo'] });
  });

  it('reports no version when neo is not on PATH or fails to run', async () => {
    vi.mocked(which).mockResolvedValue(null as never);
    await expect(checkNeoOnPath()).resolves.toEqual({ version: null, launchers: [] });

    vi.mocked(which).mockResolvedValue(['/a/neo'] as never);
    vi.mocked(execa).mockRejectedValue(new Error('boom'));
    await expect(checkNeoOnPath()).resolves.toEqual({ version: null, launchers: ['/a/neo'] });
  });
});
