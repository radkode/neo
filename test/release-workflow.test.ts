import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const release = read('.github/workflows/release.yml');

/** Each top-level job's block, keyed by job id (2-space indented keys under `jobs:`). */
function jobs(workflow: string): Record<string, string> {
  const body = workflow.slice(workflow.indexOf('\njobs:\n') + '\njobs:\n'.length);
  const blocks: Record<string, string> = {};
  const starts = [...body.matchAll(/^ {2}([a-z][a-z0-9-]*):\n/gm)];
  starts.forEach((match, index) => {
    blocks[match[1]!] = body.slice(match.index, starts[index + 1]?.index ?? body.length);
  });
  return blocks;
}

const job = jobs(release);

/** The job's own `permissions:` entries, as `key: value` lines. */
const permissions = (block: string) =>
  block
    .match(/^ {4}permissions:\n((?: {6}[^\n]+\n)+)/m)?.[1]
    ?.split('\n')
    .filter(Boolean)
    .map((line) => line.trim());

/** Every `uses:` action (without its pinned SHA) and `run:` command in a job, in order. */
const steps = (block: string) =>
  [...block.matchAll(/^ {6}(?:- )? {0,2}(uses|run): ([^\n]+)/gm)].map(([, kind, value]) =>
    kind === 'uses' ? `uses ${value!.split('@')[0]}` : `run ${value}`
  );
const count = (text: string, needle: string) => text.split(needle).length - 1;

describe('release workflow isolation', () => {
  it('has exactly the four jobs and grants nothing at workflow level', () => {
    expect(Object.keys(job)).toEqual(['verify', 'release-pr', 'publish', 'github-release']);
    expect(release).toMatch(/^permissions: \{\}$/m);
  });

  it('grants each job exactly the token scopes it needs', () => {
    expect(permissions(job['verify']!)).toEqual(['contents: read']);
    expect(permissions(job['release-pr']!)).toEqual(['contents: read']);
    expect(permissions(job['publish']!)).toEqual(['contents: read', 'id-token: write']);
    expect(permissions(job['github-release']!)).toEqual(['contents: write']);
    expect(count(release, 'id-token')).toBe(1);
  });

  it('runs only checkout, setup-node, the artifact download and the publish script where credentials are', () => {
    expect(steps(job['publish']!)).toEqual([
      'uses actions/checkout',
      'uses actions/setup-node',
      'uses actions/download-artifact',
      'run node scripts/publish-release.mjs npm "$RUNNER_TEMP/package"',
    ]);
    expect(steps(job['github-release']!)).toEqual([
      'uses actions/checkout',
      'uses actions/setup-node',
      'run node scripts/publish-release.mjs github-release',
    ]);
  });

  it('feeds the publish gates from the release-state outputs computed before install', () => {
    const verify = job['verify']!;
    expect(verify).toContain('has-releases: ${{ steps.state.outputs.has-releases }}');
    expect(verify).toContain('unpublished: ${{ steps.state.outputs.unpublished }}');
    expect(verify).toContain(
      'id: state\n        run: node scripts/release-state.mjs >> "$GITHUB_OUTPUT"'
    );
  });

  it('runs every dependency in verify, which holds no write access, secret or OIDC', () => {
    const verify = job['verify']!;
    expect(verify).not.toContain(': write');
    expect(verify).not.toContain('environment:');
    expect(verify).not.toContain('secrets.');
    expect(verify).toContain('run: test -z "${ACTIONS_ID_TOKEN_REQUEST_URL:-}"');
    for (const step of ['run: pnpm test', 'run: pnpm build', 'npm pack --ignore-scripts']) {
      expect(verify).toContain(step);
    }
    expect(verify.indexOf('run: node scripts/release-state.mjs')).toBeLessThan(
      verify.indexOf('- name: Install dependencies')
    );
  });

  it('gives the npm identity only to the publish job, which runs no repository build', () => {
    expect(count(release, 'id-token: write')).toBe(1);
    const publish = job['publish']!;
    expect(publish).toContain('id-token: write');
    expect(publish).toContain('environment: npm');
    expect(publish).toContain('run: node scripts/publish-release.mjs npm "$RUNNER_TEMP/package"');
    expect(publish).toContain(
      "if: needs.verify.outputs.has-releases == 'false' && needs.verify.outputs.unpublished == 'true'"
    );
  });

  it('keeps the release App key in the release-pr environment and installs without scripts there', () => {
    expect(count(release, 'secrets.RELEASE_APP_PRIVATE_KEY')).toBe(1);
    const pr = job['release-pr']!;
    expect(pr).toContain('environment: release-pr');
    expect(pr).toContain('private-key: ${{ secrets.RELEASE_APP_PRIVATE_KEY }}');
    expect(pr).toContain('client-id: ${{ vars.RELEASE_APP_CLIENT_ID }}');
    expect(pr).toContain('repositories: ${{ github.event.repository.name }}');
    expect(pr.match(/permission-[a-z-]+: \w+/g)).toEqual([
      'permission-contents: write',
      'permission-pull-requests: write',
      'permission-workflows: write',
    ]);
    expect(pr).toContain('GITHUB_TOKEN: ${{ steps.release-app-token.outputs.token }}');
    expect(pr).toContain('run: pnpm install --frozen-lockfile --ignore-scripts');
    expect(pr).not.toContain('id-token');
  });

  it('tags only from github-release, after publish, without OIDC', () => {
    const tag = job['github-release']!;
    expect(tag).toContain('needs: [verify, publish]');
    expect(tag).toContain('contents: write');
    expect(tag).not.toContain('id-token');
    expect(tag).toContain('run: node scripts/publish-release.mjs github-release');
    expect(tag).toContain('GH_TOKEN: ${{ secrets.GITHUB_TOKEN }}');
  });

  it('never installs or restores caches in a job that holds a credential', () => {
    for (const name of ['publish', 'github-release']) {
      expect(job[name]).not.toMatch(/pnpm|install|^ +cache: /m);
      expect(job[name]).toContain(
        'sparse-checkout: |\n            /package.json\n            /scripts/publish-release.mjs\n'
      );
    }
    expect(job['release-pr']).not.toMatch(/^ +cache: /m);
    expect(count(release, 'actions/setup-node@')).toBe(
      count(release, 'package-manager-cache: false')
    );
  });

  it('checks out without persisted credentials and downloads artifacts by id and digest', () => {
    expect(count(release, 'actions/checkout@')).toBe(count(release, 'persist-credentials: false'));
    expect(count(release, 'actions/download-artifact@')).toBe(
      count(release, 'digest-mismatch: error')
    );
    expect(count(release, 'actions/download-artifact@')).toBe(count(release, 'artifact-ids:'));
  });

  it('never interpolates job or step outputs into a shell script', () => {
    const runBlocks = release.match(/run: [|>]?[^\n]*(\n {10,}[^\n]*)*/g) ?? [];
    for (const block of runBlocks) {
      expect(block).not.toMatch(/\$\{\{\s*(needs|steps)\./);
    }
  });
});

describe('repository review policy', () => {
  it('never automerges a Renovate PR', () => {
    const hasAutomerge = (value: unknown): boolean =>
      typeof value === 'object' &&
      value !== null &&
      Object.entries(value).some(([key, inner]) => key === 'automerge' || hasAutomerge(inner));
    expect(hasAutomerge(JSON.parse(read('renovate.json')))).toBe(false);
  });

  it('makes the owner code owner of every path', () => {
    expect(read('.github/CODEOWNERS')).toMatch(/^\* @jacekradko$/m);
  });

  it('runs CI with a read-only token', () => {
    expect(read('.github/workflows/ci.yml')).toMatch(/^permissions:\n {2}contents: read$/m);
  });
});
