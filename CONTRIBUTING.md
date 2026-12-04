# Contributing to Neo CLI

Thanks for your interest in contributing to Neo CLI! This document outlines how to get started.

## Development Setup

```bash
# Clone the repository
git clone https://github.com/radkode/neo.git
cd neo

# Install dependencies
pnpm install

# Build the project
pnpm run build

# Run tests
pnpm test
```

## Local Testing

```bash
# Link for local testing
pnpm run link-local

# Test your changes
neo --help

# Unlink when done
pnpm run unlink-local
```

## Making Changes

### 1. Create a Branch

```bash
git checkout -b feature/your-feature-name
```

### 2. Make Your Changes

- Follow the existing code style (enforced by ESLint and Prettier)
- Add tests for new functionality
- Update documentation if needed

### 3. Run Quality Checks

```bash
# Lint
pnpm run lint

# Format
pnpm run format

# Test
pnpm test

# Build
pnpm run build
```

### 4. Create a Changeset

We use [Changesets](https://github.com/changesets/changesets) for version management.

```bash
pnpm changeset
```

Select the change type:

- **patch**: Bug fixes, small improvements
- **minor**: New features, enhancements
- **major**: Breaking changes

### 5. Submit a Pull Request

- Provide a clear description of your changes
- Reference any related issues
- Ensure all checks pass

## Code Style

- TypeScript with strict mode
- ESLint + Prettier for formatting
- Prefer descriptive variable names
- Keep functions focused and small

## Commit Messages

Use clear, descriptive commit messages. We follow conventional commits loosely:

```
feat: add new stash command
fix: handle edge case in git push
docs: update README examples
```

## Testing

- Write tests for new features
- Ensure existing tests pass
- Aim for good coverage on critical paths

```bash
# Run tests
pnpm test

# Watch mode
pnpm run test:watch

# Coverage
pnpm run test:coverage
```

## Releasing

Merging a changeset to `main` makes the Release workflow open or update the `chore: release package` PR. Merging that PR publishes to npm through trusted publishing, after the owner approves the run, and then creates the GitHub release.

The workflow splits the release across four jobs so that dependency code never shares a runner with a publishing credential:

- **verify** has a read-only token, no secrets and no OIDC. It reads the release state before anything is installed, then installs, tests, builds and packs the tarball with `npm pack --ignore-scripts`, and uploads it as an artifact. No other job runs dev dependencies with the npm identity or a write `GITHUB_TOKEN`; release-pr is the one remaining exception (below).
- **release-pr** runs in the `release-pr` environment, which holds the release App key. It installs with `--ignore-scripts` and runs `changesets/action` to push `changeset-release/main` and open the PR. changesets still runs beside the App token here; DD-11190 moves it out.
- **publish** runs in the `npm` environment, which requires the owner's approval and is the only job with `id-token: write`. It checks out only `package.json` and `scripts/publish-release.mjs`, downloads the tarball by artifact ID with a digest check, and verifies its sha512 and that its `package.json` matches the committed one. It then runs `npm publish <tarball> --ignore-scripts`, so nothing is rebuilt and no lifecycle script runs while the npm identity is reachable.
- **github-release** has `contents: write` and no OIDC. It tags the commit only after npm serves exactly the tarball this run packed.

Publish runs only while the committed version is missing from npm, so the approval prompt appears for a release and again on each push to `main` until that version is published (a rejected deployment prompts again on the next push). If a later job fails, use **Re-run failed jobs** on that run, not **Re-run all jobs**: a full rerun sees the version on npm and skips publishing and tagging. The packed tarball is kept for 31 days, longer than a deployment can wait for approval.

The release PR is pushed with a token from the repository's release GitHub App, not `GITHUB_TOKEN`. A PR pushed with `GITHUB_TOKEN` leaves its CI run waiting for manual approval, so the required `test (22.x)` check never reports. With the App token, CI runs on its own, and because the App authors the PR, the owner can approve it as code owner and merge it normally (`neo gh pr merge <number> --strategy squash`) with no ruleset bypass.

Settings this depends on. Set all but the last npm step before a release workflow change that needs them merges:

- The App has Contents, Pull requests and Workflows read and write (Workflows because the release branch is reset to `main`, which can carry workflow changes). It is installed on this repository only and has no entry in the `main` ruleset's bypass list.
- The repository variable `RELEASE_APP_CLIENT_ID` and the `release-pr` environment secret `RELEASE_APP_PRIVATE_KEY`. If either is missing, the Release PR job fails at "Mint release App token" and nothing is published.
- The `release-pr` and `npm` environments, each limited to the `main` branch. `npm` lists the owner as required reviewer with administrator bypass off.
- npm's trusted publisher for `@radkode/neo` names this repository, `release.yml` and the `npm` environment. Pin the environment only once this workflow is on `main`, since an older workflow that publishes without it would get E404. A mismatch fails publishing with E404 and publishes nothing.
- Repository Actions defaults are read-only and cannot approve pull requests. `.github/CODEOWNERS` makes the ruleset's code-owner review apply to every PR, including Renovate's, which no longer automerge.

## Questions?

Open an issue for questions or discussions about potential changes.
