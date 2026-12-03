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
    const frontmatter = content.match(/^---\r?\n([\s\S]*?)\r?\n?---/);
    if (frontmatter && frontmatter[1].trim() !== '') return true;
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

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  Promise.all([hasReleases(), isUnpublished()])
    .then(([releases, unpublished]) => {
      console.log(`has-releases=${releases}`);
      console.log(`unpublished=${unpublished}`);
    })
    .catch((error) => {
      console.error(error instanceof Error ? error.message : String(error));
      process.exitCode = 1;
    });
}
