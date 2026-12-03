import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFile, readdir } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isDeepStrictEqual } from 'node:util';

const USAGE = 'Usage: publish-release.mjs npm <package-dir> | github-release';

async function readManifest() {
  return JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'));
}

/** The registry document for one version, or null when npm does not have it. */
async function registryVersion(name, version) {
  const response = await fetch(
    `https://registry.npmjs.org/${encodeURIComponent(name)}/${encodeURIComponent(version)}`
  );
  if (response.status === 404) return null;
  if (!response.ok) {
    throw new Error(`Could not check npm publication: HTTP ${response.status}`);
  }
  return response.json();
}

function expectedIntegrity() {
  const integrity = process.env.PACKAGE_INTEGRITY;
  if (!integrity || !/^sha512-[A-Za-z0-9+/]{86}==$/.test(integrity)) {
    throw new Error('PACKAGE_INTEGRITY must be the sha512 integrity of the packed tarball.');
  }
  return integrity;
}

const sleep = (ms) => new Promise((done) => setTimeout(done, ms));

/** npm reads the manifest from whatever path a tarball holds, so allow exactly one package/ tree. */
function assertSinglePackageTree(tarball) {
  const entries = execFileSync('tar', ['-tzf', tarball], { encoding: 'utf8' })
    .split('\n')
    .filter(Boolean);
  const seen = new Set();
  for (const entry of entries) {
    const path = entry.replace(/\/$/, '');
    const segments = path.split('/');
    if (
      segments[0] !== 'package' ||
      segments.some((segment) => segment === '' || segment === '.' || segment === '..') ||
      seen.has(path)
    ) {
      throw new Error(`Refusing tarball entry ${JSON.stringify(entry)}.`);
    }
    seen.add(path);
  }
}

async function findTarball(dir) {
  const entries = await readdir(dir, { recursive: true });
  const tarballs = entries.filter((entry) => entry.endsWith('.tgz'));
  if (tarballs.length !== 1) {
    throw new Error(`Expected exactly one .tgz in ${dir}, found ${tarballs.length}.`);
  }
  return join(dir, tarballs[0]);
}

/** Publish the tarball the verify job packed, never a rebuild, and without lifecycle scripts. */
export async function publishToNpm(packageDir) {
  if (!packageDir) throw new Error(USAGE);
  const integrity = expectedIntegrity();
  const tarball = await findTarball(packageDir);

  const bytes = await readFile(tarball);
  const actual = `sha512-${createHash('sha512').update(bytes).digest('base64')}`;
  if (actual !== integrity) {
    throw new Error(`Tarball integrity ${actual} does not match the packed ${integrity}.`);
  }

  assertSinglePackageTree(tarball);
  const manifest = await readManifest();
  const packed = JSON.parse(
    execFileSync('tar', ['-xzOf', tarball, 'package/package.json'], { encoding: 'utf8' })
  );
  if (!isDeepStrictEqual(packed, manifest)) {
    throw new Error('The packed package.json differs from the committed package.json.');
  }

  const published = await registryVersion(manifest.name, manifest.version);
  if (published) {
    if (published.dist?.integrity === integrity) {
      console.log(`${manifest.name}@${manifest.version} is already published from this tarball.`);
      return;
    }
    throw new Error(
      `${manifest.name}@${manifest.version} is already published from a different tarball.`
    );
  }

  execFileSync('npm', ['publish', tarball, '--access', 'public', '--ignore-scripts'], {
    stdio: 'inherit',
  });
}

/** Tag the publishing commit, but only once npm serves exactly the tarball this run packed. */
export async function createGitHubRelease() {
  const repository = process.env.GITHUB_REPOSITORY;
  const commit = process.env.GITHUB_SHA;
  const token = process.env.GH_TOKEN;
  if (!repository || !commit || !token) {
    throw new Error('GITHUB_REPOSITORY, GITHUB_SHA, and GH_TOKEN are required.');
  }
  const integrity = expectedIntegrity();

  const { name, version } = await readManifest();
  // A version npm just accepted can take a moment to appear on the registry.
  let published = await registryVersion(name, version);
  for (let attempt = 1; !published && attempt < 6; attempt++) {
    await sleep(attempt * 5000);
    published = await registryVersion(name, version);
  }
  if (published?.dist?.integrity !== integrity) {
    throw new Error(
      `npm does not serve ${name}@${version} from this run's tarball; refusing to tag.`
    );
  }

  const tag = `v${version}`;
  const release = await fetch(
    `https://api.github.com/repos/${repository}/releases/tags/${encodeURIComponent(tag)}`,
    {
      headers: {
        Accept: 'application/vnd.github+json',
        Authorization: `Bearer ${token}`,
        'X-GitHub-Api-Version': '2022-11-28',
      },
    }
  );
  if (release.ok) {
    console.log(`GitHub release ${tag} already exists.`);
    return;
  }
  if (release.status !== 404) {
    throw new Error(`Could not check GitHub release: HTTP ${release.status}`);
  }

  execFileSync(
    'gh',
    [
      'release',
      'create',
      tag,
      '--repo',
      repository,
      '--target',
      commit,
      '--title',
      tag,
      '--generate-notes',
    ],
    { stdio: 'inherit' }
  );
}

export async function main(argv) {
  const [mode, packageDir] = argv;
  if (mode === 'npm') return publishToNpm(packageDir);
  if (mode === 'github-release') return createGitHubRelease();
  throw new Error(USAGE);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2)).catch((error) => {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  });
}
