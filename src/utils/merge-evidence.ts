import { execa } from 'execa';

export interface MergeEvidence {
  /** true: the local tip is merged; false: known not merged; null: no evidence either way */
  merged: boolean | null;
  tip: string;
  prUrl?: string;
  reason?: string;
}

interface PullRequestHead {
  number?: number;
  state?: string;
  url?: string;
  headRefOid?: string;
  baseRefName?: string;
}

const short = (oid: string) => oid.slice(0, 7);

export async function readBranchTip(branch: string, cwd?: string): Promise<string> {
  const { stdout } = await execa(
    'git',
    ['rev-parse', '--verify', '--quiet', `refs/heads/${branch}^{commit}`],
    cwd ? { cwd } : {}
  );
  return stdout.trim();
}

async function isAncestor(commit: string, of: string, cwd?: string): Promise<boolean> {
  try {
    await execa('git', ['merge-base', '--is-ancestor', commit, of], cwd ? { cwd } : {});
    return true;
  } catch {
    return false;
  }
}

async function hasCommit(oid: string, cwd?: string): Promise<boolean> {
  try {
    await execa('git', ['cat-file', '-e', `${oid}^{commit}`], cwd ? { cwd } : {});
    return true;
  } catch {
    return false;
  }
}

/** Make a PR head that only GitHub has (pushed or updated there) available locally. */
async function ensurePrHead(pr: PullRequestHead, cwd?: string): Promise<boolean> {
  const oid = pr.headRefOid!;
  if (await hasCommit(oid, cwd)) return true;
  const refspec = pr.number ? `refs/pull/${pr.number}/head` : oid;
  try {
    await execa('git', ['fetch', '--no-tags', '--quiet', 'origin', refspec], cwd ? { cwd } : {});
  } catch {
    return false;
  }
  return hasCommit(oid, cwd);
}

async function listPullRequests(branch: string, cwd?: string): Promise<PullRequestHead[] | null> {
  try {
    const { stdout } = await execa(
      'gh',
      [
        'pr',
        'list',
        '--head',
        branch,
        '--state',
        'all',
        '--json',
        'number,state,url,headRefOid,baseRefName',
        '--limit',
        '100',
      ],
      { stdio: ['ignore', 'pipe', 'pipe'], ...(cwd ? { cwd } : {}) }
    );
    const parsed: unknown = JSON.parse(stdout);
    return Array.isArray(parsed) ? (parsed as PullRequestHead[]) : null;
  } catch {
    return null;
  }
}

/**
 * Decide from exact commit identity whether deleting `branch` can lose work.
 * Merged means the local tip is contained in `baseRef`, or in the head of a PR merged into `baseName`.
 */
export async function findMergeEvidence(
  branch: string,
  baseName: string,
  baseRef: string,
  cwd?: string
): Promise<MergeEvidence> {
  const tip = await readBranchTip(branch, cwd);
  if (await isAncestor(tip, baseRef, cwd)) return { merged: true, tip };

  const prs = await listPullRequests(branch, cwd);
  if (!prs || prs.length === 0) return { merged: null, tip };

  const mergedIntoBase = prs.filter((pr) => pr.state === 'MERGED' && pr.baseRefName === baseName);
  let unavailable: PullRequestHead | undefined;
  for (const pr of mergedIntoBase) {
    if (!pr.headRefOid) continue;
    if (pr.headRefOid === tip) return { merged: true, tip, ...(pr.url ? { prUrl: pr.url } : {}) };
    if (!(await ensurePrHead(pr, cwd))) {
      unavailable ??= pr;
      continue;
    }
    if (await isAncestor(tip, pr.headRefOid, cwd)) {
      return { merged: true, tip, ...(pr.url ? { prUrl: pr.url } : {}) };
    }
  }
  if (unavailable) {
    return {
      merged: null,
      tip,
      ...(unavailable.url ? { prUrl: unavailable.url } : {}),
      reason: `the head ${short(unavailable.headRefOid!)} of its merged PR could not be fetched`,
    };
  }

  const closest = mergedIntoBase[0] ?? prs[0]!;
  const reason =
    closest.state === 'MERGED' && closest.baseRefName === baseName && closest.headRefOid
      ? `local tip ${short(tip)} is not in the merged PR head ${short(closest.headRefOid)}`
      : closest.state === 'MERGED'
        ? `its PR merged into ${closest.baseRefName ?? 'another branch'}, not ${baseName}`
        : `its PR is ${(closest.state ?? 'not merged').toLowerCase()}`;
  return { merged: false, tip, ...(closest.url ? { prUrl: closest.url } : {}), reason };
}

/** Force-delete `branch` only while it still points at `expectedTip`. */
export async function deleteBranchAt(
  branch: string,
  expectedTip: string,
  cwd?: string
): Promise<void> {
  const tip = await readBranchTip(branch, cwd);
  if (tip !== expectedTip) {
    throw new Error(
      `Branch "${branch}" moved from ${short(expectedTip)} to ${short(tip)} while finishing; not deleting it.`
    );
  }
  await execa('git', ['branch', '-D', branch], cwd ? { cwd } : {});
}
