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

Merging a changeset to `main` makes the Release workflow open or update the `chore: release package` PR. Merging that PR publishes to npm through trusted publishing and creates the GitHub release.

The release PR is pushed with a token from the repository's release GitHub App, not `GITHUB_TOKEN`. A PR pushed with `GITHUB_TOKEN` leaves its CI run waiting for manual approval, so the required `test (22.x)` check never reports. With the App token, CI runs on its own. Because the App authors the PR, a maintainer can approve it and merge normally (`neo gh pr merge <number> --strategy squash`) with no ruleset bypass.

The App needs:

- Repository permissions: Contents, Pull requests and Workflows set to read and write. Workflows is needed because the release branch is reset to `main`, which can carry workflow file changes.
- Installation on this repository only, and no entry in the `main` ruleset's bypass list.
- Its client ID in the repository variable `RELEASE_APP_CLIENT_ID` and a private key in the repository secret `RELEASE_APP_PRIVATE_KEY`.

If either is missing, the Release workflow fails at "Mint release App token" and nothing is published, so set them up before any change to the release workflow that depends on them merges. The workflow deletes the token from `~/.netrc` right after the release PR step, before `npm publish` runs build and test code.

## Questions?

Open an issue for questions or discussions about potential changes.
