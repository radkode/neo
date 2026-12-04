import { readFile, readdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = new URL('../', import.meta.url);

/** True when any changeset names a package to release; empty changesets do not. */
export async function hasReleases() {
  const dir = new URL('.changeset/', root);
  for (const file of await readdir(dir)) {
    if (!file.endsWith('.md') || file === 'README.md') continue;
    const content = await readFile(new URL(file, dir), 'utf8');
    // The frontmatter pattern @changesets/parse uses; blank and comment lines name no package.
    const frontmatter = content.match(/\s*---([^]*?)\n\s*---(\s*(?:\n|$))/);
    const names = frontmatter?.[1]
      .split('\n')
      .map((line) => line.trim())
      .filter((line) => line !== '' && !line.startsWith('#'));
    if (names?.length) return true;
  }
  return false;
}

/** True when npm has no copy of the committed version. */
export async function isUnpublished() {
  const { name, version } = JSON.parse(await readFile(new URL('package.json', root), 'utf8'));
  const response = await fetch(
    `https://registry.npmjs.org/${encodeURIComponent(name)}/${encodeURIComponent(version)}`
  );
  if (response.status === 404) return true;
  if (response.ok) return false;
  throw new Error(`Could not check npm publication: HTTP ${response.status}`);
}

/** The verify job's step outputs, in $GITHUB_OUTPUT format. */
export async function releaseOutputs() {
  const [releases, unpublished] = await Promise.all([hasReleases(), isUnpublished()]);
  return `has-releases=${releases}\nunpublished=${unpublished}\n`;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  releaseOutputs()
    .then((outputs) => process.stdout.write(outputs))
    .catch((error) => {
      console.error(error instanceof Error ? error.message : String(error));
      process.exitCode = 1;
    });
}
