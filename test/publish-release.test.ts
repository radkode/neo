import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFile, readdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

vi.mock('node:child_process', () => ({ execFileSync: vi.fn() }));
vi.mock('node:fs/promises', () => ({ readFile: vi.fn(), readdir: vi.fn() }));

const fetchMock = vi.fn<typeof fetch>();
const commit = '0123456789abcdef0123456789abcdef01234567';
const manifest = { name: '@radkode/neo', version: '2.0.0', scripts: { build: 'tsc' } };
const tarballBytes = Buffer.from('packed tarball bytes');
const integrity = `sha512-${createHash('sha512').update(tarballBytes).digest('base64')}`;
const otherIntegrity = `sha512-${createHash('sha512').update('something else').digest('base64')}`;
const tarball = '/tmp/package/radkode-neo-2.0.0.tgz';
const listing = 'package/\npackage/package.json\npackage/dist/cli.js\n';

function tarMock(entries = listing, packed: object = manifest) {
  vi.mocked(execFileSync).mockImplementation(((command: string, args: string[]) => {
    if (command !== 'tar') return '';
    return args[0] === '-tzf' ? entries : JSON.stringify(packed);
  }) as never);
}

type Script = {
  publishToNpm: (dir?: string) => Promise<void>;
  createGitHubRelease: () => Promise<void>;
  main: (argv: string[]) => Promise<void>;
};
let script: Script;

beforeAll(async () => {
  script = await import(new URL('../scripts/publish-release.mjs', import.meta.url).href);
});

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv('GITHUB_REPOSITORY', 'radkode/neo');
  vi.stubEnv('GITHUB_SHA', commit);
  vi.stubEnv('GH_TOKEN', 'fixture-token');
  vi.stubEnv('PACKAGE_INTEGRITY', integrity);
  vi.stubGlobal('fetch', fetchMock);
  vi.spyOn(console, 'log').mockImplementation(() => {});
  vi.mocked(readFile).mockImplementation(async (path) => {
    if (path === tarball) return tarballBytes;
    if (String(path).endsWith('/package.json')) return JSON.stringify(manifest);
    throw new Error(`unexpected read of ${String(path)}`);
  });
  vi.mocked(readdir).mockResolvedValue(['radkode-neo-2.0.0.tgz'] as never);
  tarMock();
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

const npmCalls = () => vi.mocked(execFileSync).mock.calls.filter(([command]) => command === 'npm');

describe('publish-release npm mode', () => {
  it('publishes the verified tarball itself, with lifecycle scripts off', async () => {
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 404 }));
    await script.publishToNpm('/tmp/package');
    expect(readdir).toHaveBeenCalledWith('/tmp/package', { recursive: true });
    expect(execFileSync).toHaveBeenNthCalledWith(1, 'tar', ['-tzf', tarball], {
      encoding: 'utf8',
    });
    expect(execFileSync).toHaveBeenNthCalledWith(
      2,
      'tar',
      ['-xzOf', tarball, 'package/package.json'],
      { encoding: 'utf8' }
    );
    expect(execFileSync).toHaveBeenNthCalledWith(
      3,
      'npm',
      ['publish', tarball, '--access', 'public', '--ignore-scripts'],
      { stdio: 'inherit' }
    );
    expect(fetchMock.mock.calls[0]?.[0]).toBe('https://registry.npmjs.org/%40radkode%2Fneo/2.0.0');
  });

  it('refuses a tarball whose bytes do not match the packed integrity', async () => {
    vi.stubEnv('PACKAGE_INTEGRITY', otherIntegrity);
    await expect(script.publishToNpm('/tmp/package')).rejects.toThrow('does not match the packed');
    expect(execFileSync).not.toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('refuses a tarball whose package.json differs from the committed one', async () => {
    tarMock(listing, { ...manifest, scripts: { ...manifest.scripts, prepublishOnly: 'x' } });
    await expect(script.publishToNpm('/tmp/package')).rejects.toThrow(
      'differs from the committed package.json'
    );
    expect(npmCalls()).toHaveLength(0);
  });

  it.each([
    ['a second manifest outside package/', `${listing}zz/package.json\n`],
    ['a parent-directory segment', `${listing}package/../package.json\n`],
    ['a repeated path', `${listing}package/package.json\n`],
    ['an empty segment', `${listing}package//x.js\n`],
  ])(
    'refuses a tarball with %s, since npm would read that manifest instead',
    async (_l, entries) => {
      tarMock(entries);
      await expect(script.publishToNpm('/tmp/package')).rejects.toThrow('Refusing tarball entry');
      expect(npmCalls()).toHaveLength(0);
    }
  );

  it.each([[[]], [['a.tgz', 'nested/b.tgz']]])(
    'refuses unless exactly one tarball was downloaded (%j)',
    async (entries) => {
      vi.mocked(readdir).mockResolvedValue(entries as never);
      await expect(script.publishToNpm('/tmp/package')).rejects.toThrow(
        'Expected exactly one .tgz'
      );
      expect(execFileSync).not.toHaveBeenCalled();
    }
  );

  it('finds the tarball inside a nested download directory', async () => {
    vi.mocked(readdir).mockResolvedValue(['npm-package/radkode-neo-2.0.0.tgz'] as never);
    vi.mocked(readFile).mockImplementation(async (path) =>
      path === '/tmp/package/npm-package/radkode-neo-2.0.0.tgz'
        ? tarballBytes
        : JSON.stringify(manifest)
    );
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 404 }));
    await script.publishToNpm('/tmp/package');
    expect(npmCalls()[0]?.[1]).toEqual([
      'publish',
      '/tmp/package/npm-package/radkode-neo-2.0.0.tgz',
      '--access',
      'public',
      '--ignore-scripts',
    ]);
  });

  it.each([undefined, '', 'sha1-abc', 'sha512-short'])(
    'requires a sha512 PACKAGE_INTEGRITY before touching anything (%s)',
    async (value) => {
      vi.stubEnv('PACKAGE_INTEGRITY', value);
      await expect(script.publishToNpm('/tmp/package')).rejects.toThrow('PACKAGE_INTEGRITY');
      expect(readdir).not.toHaveBeenCalled();
      expect(fetchMock).not.toHaveBeenCalled();
    }
  );

  it('does nothing when npm already serves this exact tarball', async () => {
    fetchMock.mockResolvedValueOnce(Response.json({ dist: { integrity } }));
    await script.publishToNpm('/tmp/package');
    expect(npmCalls()).toHaveLength(0);
  });

  it('fails when npm already serves a different tarball for this version', async () => {
    fetchMock.mockResolvedValueOnce(Response.json({ dist: { integrity: otherIntegrity } }));
    await expect(script.publishToNpm('/tmp/package')).rejects.toThrow('from a different tarball');
    expect(npmCalls()).toHaveLength(0);
  });

  it('does not publish when the registry returns an unexpected failure', async () => {
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 503 }));
    await expect(script.publishToNpm('/tmp/package')).rejects.toThrow(
      'Could not check npm publication: HTTP 503'
    );
    expect(npmCalls()).toHaveLength(0);
  });

  it('does not publish when the registry cannot be reached', async () => {
    fetchMock.mockRejectedValueOnce(new Error('network unavailable'));
    await expect(script.publishToNpm('/tmp/package')).rejects.toThrow('network unavailable');
    expect(npmCalls()).toHaveLength(0);
  });

  it('needs no GitHub token', async () => {
    vi.stubEnv('GH_TOKEN', undefined);
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 404 }));
    await script.publishToNpm('/tmp/package');
    expect(npmCalls()).toHaveLength(1);
  });
});

describe('publish-release github-release mode', () => {
  it('tags the publishing commit once npm serves this run’s tarball', async () => {
    fetchMock.mockResolvedValueOnce(Response.json({ dist: { integrity } }));
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 404 }));
    await script.createGitHubRelease();
    expect(execFileSync).toHaveBeenCalledExactlyOnceWith(
      'gh',
      [
        'release',
        'create',
        'v2.0.0',
        '--repo',
        'radkode/neo',
        '--target',
        commit,
        '--title',
        'v2.0.0',
        '--generate-notes',
      ],
      { stdio: 'inherit' }
    );
  });

  it.each([
    ['a different tarball', () => Response.json({ dist: { integrity: otherIntegrity } })],
    ['no integrity', () => Response.json({ version: '2.0.0' })],
  ])('refuses to tag when npm serves %s', async (_label, response) => {
    fetchMock.mockResolvedValueOnce(response());
    await expect(script.createGitHubRelease()).rejects.toThrow('refusing to tag');
    expect(execFileSync).not.toHaveBeenCalled();
    expect(fetchMock).toHaveBeenCalledOnce();
  });

  it('waits for a just-published version to appear before tagging', async () => {
    vi.useFakeTimers();
    try {
      fetchMock.mockResolvedValueOnce(new Response(null, { status: 404 }));
      fetchMock.mockResolvedValueOnce(new Response(null, { status: 404 }));
      fetchMock.mockResolvedValueOnce(Response.json({ dist: { integrity } }));
      fetchMock.mockResolvedValueOnce(new Response(null, { status: 404 }));
      const tagged = script.createGitHubRelease();
      await vi.advanceTimersByTimeAsync(15_000);
      await tagged;
      expect(fetchMock).toHaveBeenCalledTimes(4);
      expect(vi.mocked(execFileSync).mock.calls[0]?.[0]).toBe('gh');
    } finally {
      vi.useRealTimers();
    }
  });

  it('refuses to tag a version npm still does not serve after retrying', async () => {
    vi.useFakeTimers();
    try {
      fetchMock.mockImplementation(async () => new Response(null, { status: 404 }));
      const tagged = expect(script.createGitHubRelease()).rejects.toThrow('refusing to tag');
      await vi.advanceTimersByTimeAsync(75_000);
      await tagged;
      expect(fetchMock).toHaveBeenCalledTimes(6);
      expect(execFileSync).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
      fetchMock.mockReset();
    }
  });

  it('does nothing when the release already exists', async () => {
    fetchMock.mockResolvedValueOnce(Response.json({ dist: { integrity } }));
    fetchMock.mockResolvedValueOnce(Response.json({ tag_name: 'v2.0.0' }));
    await script.createGitHubRelease();
    expect(execFileSync).not.toHaveBeenCalled();
  });

  it('reports GitHub authentication failures instead of treating them as a missing release', async () => {
    fetchMock.mockResolvedValueOnce(Response.json({ dist: { integrity } }));
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 401 }));
    await expect(script.createGitHubRelease()).rejects.toThrow(
      'Could not check GitHub release: HTTP 401'
    );
    expect(execFileSync).not.toHaveBeenCalled();
  });

  it('propagates release creation failures for a retry of the failed job', async () => {
    fetchMock.mockResolvedValueOnce(Response.json({ dist: { integrity } }));
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 404 }));
    vi.mocked(execFileSync).mockImplementationOnce(() => {
      throw new Error('release creation failed');
    });
    await expect(script.createGitHubRelease()).rejects.toThrow('release creation failed');
  });

  it('requires the GitHub context before performing any external action', async () => {
    vi.stubEnv('GH_TOKEN', undefined);
    await expect(script.createGitHubRelease()).rejects.toThrow(
      'GITHUB_REPOSITORY, GITHUB_SHA, and GH_TOKEN are required'
    );
    expect(execFileSync).not.toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe('publish-release CLI', () => {
  it.each([[[]], [['publish']], [['npm']]])('rejects %j with usage', async (argv) => {
    await expect(script.main(argv)).rejects.toThrow('Usage: publish-release.mjs');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('fails safely when github-release runs without a GitHub token', async () => {
    const { spawnSync } =
      await vi.importActual<typeof import('node:child_process')>('node:child_process');
    const path = fileURLToPath(new URL('../scripts/publish-release.mjs', import.meta.url));
    const result = spawnSync(process.execPath, [path, 'github-release'], {
      env: { ...process.env, GH_TOKEN: '' },
      encoding: 'utf8',
    });
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('GITHUB_REPOSITORY, GITHUB_SHA, and GH_TOKEN are required.');
    expect(result.stdout).toBe('');
  });
});
