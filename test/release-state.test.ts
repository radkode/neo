import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFile, readdir } from 'node:fs/promises';

vi.mock('node:fs/promises', () => ({ readFile: vi.fn(), readdir: vi.fn() }));

const fetchMock = vi.fn<typeof fetch>();
let state: {
  hasReleases: () => Promise<boolean>;
  isUnpublished: () => Promise<boolean>;
  releaseOutputs: () => Promise<string>;
};

beforeAll(async () => {
  state = await import(new URL('../scripts/release-state.mjs', import.meta.url).href);
});

function changesets(files: Record<string, string>) {
  vi.mocked(readdir).mockResolvedValue(Object.keys(files) as never);
  vi.mocked(readFile).mockImplementation(async (path) => {
    const name = String(path).split('/').pop()!;
    if (name === 'package.json') return JSON.stringify({ name: '@radkode/neo', version: '2.0.0' });
    return files[name]!;
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('release state', () => {
  it('reports a release for a changeset that names a package', async () => {
    changesets({
      'README.md': '# Changesets\n',
      'empty.md': '---\n---\n',
      'fix.md': "---\n'@radkode/neo': patch\n---\n\nFix it.\n",
    });
    expect(await state.hasReleases()).toBe(true);
  });

  it.each([
    [{ 'README.md': "---\n'@radkode/neo': patch\n---\n" }],
    [{ 'empty.md': '---\n---\n' }],
    [{ 'crlf.md': '---\r\n---\r\n' }],
    [{ 'comment.md': '---\n# nothing to release\n\n---\n' }],
    [{ 'config.json': '{}' }],
    [{}],
  ])('reports no release for README, empty changesets or non-markdown (%j)', async (files) => {
    changesets(files);
    expect(await state.hasReleases()).toBe(false);
  });

  it('reads a changeset whose frontmatter starts after leading whitespace', async () => {
    changesets({ 'indented.md': "\n  ---\n'@radkode/neo': minor\n  ---\n" });
    expect(await state.hasReleases()).toBe(true);
  });

  it('prints the step outputs under the names release.yml reads', async () => {
    changesets({ 'fix.md': "---\n'@radkode/neo': patch\n---\n" });
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 404 }));
    expect(await state.releaseOutputs()).toBe('has-releases=true\nunpublished=true\n');
  });

  it('treats a 404 from npm as unpublished and a 200 as published', async () => {
    changesets({});
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 404 }));
    expect(await state.isUnpublished()).toBe(true);
    expect(fetchMock.mock.calls[0]?.[0]).toBe('https://registry.npmjs.org/%40radkode%2Fneo/2.0.0');
    fetchMock.mockResolvedValueOnce(Response.json({ version: '2.0.0' }));
    expect(await state.isUnpublished()).toBe(false);
  });

  it('fails rather than guessing when the registry errors', async () => {
    changesets({});
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 503 }));
    await expect(state.isUnpublished()).rejects.toThrow('HTTP 503');
  });
});
