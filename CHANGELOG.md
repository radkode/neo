# @radkode/neo

## 1.14.2

### Patch Changes

- [#117](https://github.com/radkode/neo/pull/117) [`b0d3c64`](https://github.com/radkode/neo/commit/b0d3c64202bc5ef42cc1cd7f9b62c34884373edf) Thanks [@jacekradko](https://github.com/jacekradko)! - `neo update` now updates the global install it is running from, using the package manager that installed it, instead of picking one from the current directory's lockfile. A pnpm install is no longer duplicated by `npm install -g`, an npm install under nvm updates its own prefix, and a linked development checkout is refused. The update installs the exact checked version from an empty directory, then warns when the `neo` on your PATH still reports an older version.

## 1.14.1

### Patch Changes

- [#114](https://github.com/radkode/neo/pull/114) [`eab7225`](https://github.com/radkode/neo/commit/eab7225aa0c0e20a90864c470e2c684edfb5f7b0) Thanks [@jacekradko](https://github.com/jacekradko)! - `neo work finish` and `neo git branch` cleanup no longer force-delete a branch on a guess. They delete an unmerged-looking branch only when its exact local tip is contained in the base or in the head of a PR merged into the base, and re-check the tip right before deleting. A branch that gained commits after its PR merged, reuses an old PR's name, was merged into another base, or merely resembles a commit on main is now kept (`work finish` asks for `--force`; cleanup skips it).

## 1.14.0

### Minor Changes

- [#112](https://github.com/radkode/neo/pull/112) [`f5d892e`](https://github.com/radkode/neo/commit/f5d892e040deb6d48906d8f5c12328e8c38e220d) Thanks [@jacekradko](https://github.com/jacekradko)! - `neo gh pr create` and `neo pr` no longer post the repository's PR template as the PR body under `--yes`, `--json` or in non-interactive runs unless you pass the new `--use-template` flag. Template lookup now skips templates that are symlinks, resolve outside the repository, or are larger than 64 KiB, so a cloned repository cannot make neo publish a local file in a PR body.

### Patch Changes

- [#97](https://github.com/radkode/neo/pull/97) [`a3a7d37`](https://github.com/radkode/neo/commit/a3a7d3781b3b6620c1e0466b8bdecc7744827f6e) Thanks [@jacekradko](https://github.com/jacekradko)! - Refuse symlinked agent context paths, bind `.neo` discovery to the Git root, and write `contexts.json` and `config.json` through an exclusive no-follow temporary file so agent context writes cannot overwrite files outside the repository.

## 1.13.1

### Patch Changes

- [#109](https://github.com/radkode/neo/pull/109) [`dc5cf16`](https://github.com/radkode/neo/commit/dc5cf1641c57c07ade3f057a473ae64becba1c9e) Thanks [@jacekradko](https://github.com/jacekradko)! - `neo git worktree prune` keeps a worktree that holds another worktree under its path. Removing the parent used to delete the nested one as ignored files, skipping its own dirty, locked, in-use and open-PR checks. When some removals fail, `--json` now prints one document (with `ok: false` and the `failed` list) and exits 1, instead of following it with a second error object.

## 1.13.0

### Minor Changes

- [#103](https://github.com/radkode/neo/pull/103) [`f2273f3`](https://github.com/radkode/neo/commit/f2273f3c0b9207d6ec207e91157976026660ef86) Thanks [@jacekradko](https://github.com/jacekradko)! - Add `neo gh pr status`, a read-only view of whether a pull request can merge: checks (required ones decide when branch protection names any), review decision, unresolved review threads, and mergeability, reduced to one verdict with its reasons. `--wait` polls until checks settle and exits `0` only when the PR is ready or merged. `neo gh pr merge --head <sha>` refuses to merge unless the PR head is still the commit you inspected. `neo work ship` now points at `neo gh pr status --wait` once the PR is open.

  Fix upstream tracking for pushed branches: `neo git push` sets the upstream on a branch's first push, `neo work ship` retargets a branch that still tracks the base to its own remote branch, and `neo work start` no longer makes new branches track the base.

- [#101](https://github.com/radkode/neo/pull/101) [`b21380a`](https://github.com/radkode/neo/commit/b21380a0e7c647432cd73c8494315ef300237af9) Thanks [@jacekradko](https://github.com/jacekradko)! - `neo init` now offers the opt-in pnpm and yarn aliases (`--pnpm`, `--yarn`, and `--no-pnpm`/`--no-yarn` to remove them), preselecting the ones `~/.zshrc` already has and recording the choice in config. Non-interactive runs keep the current aliases. `neo init` also generates shell completions from the full command tree, so completions written at install time now include `pnpm`, `yarn`, `verify`, `work`, and every other command instead of a hard-coded subset.

- [#106](https://github.com/radkode/neo/pull/106) [`613715f`](https://github.com/radkode/neo/commit/613715f9173f45f97c7c9c767cfa33c0617ea6c0) Thanks [@jacekradko](https://github.com/jacekradko)! - `neo gh pr create` (and its `neo pr` alias) accepts `--body-file <path>` / `-F`, with `-` reading stdin, so a multi-paragraph PR body no longer has to go through `--body` quoting; the file is passed through exactly as written, and combining it with `--body` is an error. `--head <branch>` / `-H` opens a PR for a branch that is not checked out, including `<owner>:<branch>`, without guarding or pushing the checked-out branch. Every PR neo creates (`gh pr create`, `ai pr`, `work ship`) now hands the body to gh on stdin, keeping it out of the process list, shell history, debug logs, and error messages.

- [#105](https://github.com/radkode/neo/pull/105) [`675ce55`](https://github.com/radkode/neo/commit/675ce553905c3810093106737b243dd41640bfc9) Thanks [@jacekradko](https://github.com/jacekradko)! - `neo git push` now guards protected branches by where a push lands instead of by the checked-out branch. Protected means the remote's default branch plus `main` and `master`. Neo parses every refspec, so `HEAD:main` from a feature branch is no longer pushed unchecked, and deleting an unrelated branch from a `main` checkout no longer asks for main-push confirmation. Force-pushes, deletions, and pushes neo cannot resolve (`--mirror`, `--all`, `--prune`, wildcards, `remote.<name>.push` mappings) of protected branches need `--allow-main` or a confirmation. A checkout can allow plain pushes of its default branch with `git config neo.allowMainPush true`. `--allow-main` replaces `--force-main`, which keeps working as a hidden alias. `--dry-run` now honors the remote and refspecs given and reports each destination. Every refspec after the remote is now pushed, and the value of `-o`/`--push-option` is no longer mistaken for the remote.

- [#108](https://github.com/radkode/neo/pull/108) [`4f97add`](https://github.com/radkode/neo/commit/4f97addb17d0371d4edaf85d1eef12b166d4c281) Thanks [@jacekradko](https://github.com/jacekradko)! - Add `neo git worktree prune`: lists linked worktrees whose work is already preserved (merged into the default branch, patch-equivalent, or contained in a merged or closed PR) and removes them with `--yes`, deleting their local branches. Dirty, untracked, locked, in-use, open-PR and out-of-repository worktrees are kept.

### Patch Changes

- [#107](https://github.com/radkode/neo/pull/107) [`1a76893`](https://github.com/radkode/neo/commit/1a76893e1f17ab746b9cb7fbab2c0742c98409d9) Thanks [@jacekradko](https://github.com/jacekradko)! - `neo git push` now reports its final outcome once on every path. After `--on-reject pull-rebase` or `--on-reject force` recovers a rejected push, `--json` emits the usual success envelope with `recovery` set to the strategy used (it previously printed nothing), and text mode shows the rejection as a warning followed by the result instead of an error line. The pull-rebase recovery rebases onto the remote and branch the push targets rather than always `origin/<current branch>`. The force fallback keeps a caller's `--force-with-lease`, scoped or bare, instead of adding `--force`, which discarded the lease's expected-value check. Push failures keep git's stderr and exit code in the JSON error (credentials redacted), a cancelled or repeated rejection reports `GIT_NON_FAST_FORWARD`, and an authenticated account without write access is reported as `GIT_PERMISSION_DENIED`.

- [#104](https://github.com/radkode/neo/pull/104) [`8112955`](https://github.com/radkode/neo/commit/81129554d68318ffca481f43114d9a895ee9659d) Thanks [@jacekradko](https://github.com/jacekradko)! - `neo git push` now retargets a branch that still tracks the remote's default branch, such as one created with `git checkout -b x origin/main`, to its own remote branch when it pushes it, and reports the upstream it replaced (`replacedUpstream` in JSON). Branches tracking a different remote or another feature branch keep their upstream.

## 1.12.0

### Minor Changes

- [#98](https://github.com/radkode/neo/pull/98) [`cc673f7`](https://github.com/radkode/neo/commit/cc673f74f806f308c634f1129079b04ef4fe9e8d) Thanks [@jacekradko](https://github.com/jacekradko)! - Add `neo yarn` with repository-local `.env.yarn.local` discovery and an opt-in yarn shell alias (`neo alias setup --yarn`), matching `neo pnpm` so Yarn package tokens stay out of the parent shell environment. `neo pnpm` and `neo yarn` now report when the package manager cannot be started instead of exiting silently, and `neo alias setup` detects conflicting aliases written without quotes.

## 1.11.0

### Minor Changes

- [#92](https://github.com/radkode/neo/pull/92) [`a842c5b`](https://github.com/radkode/neo/commit/a842c5bb59cb1d7be1c4abcf8cf44749d474902b) Thanks [@jacekradko](https://github.com/jacekradko)! - Add `neo pnpm` with repository-local `.env.pnpm.local` discovery and an opt-in pnpm shell alias, keeping package-manager tokens out of the parent shell environment.

## 1.10.1

### Patch Changes

- [#89](https://github.com/radkode/neo/pull/89) [`4b9bca2`](https://github.com/radkode/neo/commit/4b9bca2117373e6319137cddf560e380b8e47a8b) Thanks [@jacekradko](https://github.com/jacekradko)! - Give failure paths real error codes, categories and suggestions under --json

## 1.10.0

### Minor Changes

- [#88](https://github.com/radkode/neo/pull/88) [`805d9ad`](https://github.com/radkode/neo/commit/805d9ada6b8620138c2931c04251b856f2816b6b) Thanks [@jacekradko](https://github.com/jacekradko)! - Add guarded pull request merging with auto-merge, structured output, and safe remote branch cleanup.

### Patch Changes

- [#85](https://github.com/radkode/neo/pull/85) [`b13c7dd`](https://github.com/radkode/neo/commit/b13c7dd828a7c23df85659f076bcc12824192ef0) Thanks [@jacekradko](https://github.com/jacekradko)! - Keep local CLI builds runnable after their source worktree is removed.

## 1.9.2

### Patch Changes

- [#75](https://github.com/radkode/neo/pull/75) [`1082839`](https://github.com/radkode/neo/commit/10828399a36e2d58dec0b2cd6fde0e8bf16735f6) Thanks [@jacekradko](https://github.com/jacekradko)! - Place worktrees started from linked checkouts under the primary repository's `.worktrees` directory.

- [#78](https://github.com/radkode/neo/pull/78) [`aa5c134`](https://github.com/radkode/neo/commit/aa5c134395fa74b90c19e487d396fff17cb8768c) Thanks [@jacekradko](https://github.com/jacekradko)! - Honor configured upstreams and multi-head pulls during recovery, and make `--no-rebase` select merge reconciliation.

- [#81](https://github.com/radkode/neo/pull/81) [`a427357`](https://github.com/radkode/neo/commit/a427357768bdb825098af98884218c5ac546a094) Thanks [@jacekradko](https://github.com/jacekradko)! - Await Commander hooks and actions at the CLI entrypoint so async failures use Neo's normal error handling.

- [#83](https://github.com/radkode/neo/pull/83) [`7f5e3af`](https://github.com/radkode/neo/commit/7f5e3af4c853b541f4eadfd38790b37e3ea0c05c) Thanks [@jacekradko](https://github.com/jacekradko)! - Keep package imports inert while preserving direct and installed CLI entrypoints.

- [#84](https://github.com/radkode/neo/pull/84) [`aac5723`](https://github.com/radkode/neo/commit/aac57234f4b27a5529c12df9c3650b4c7260e941) Thanks [@jacekradko](https://github.com/jacekradko)! - Reject `work start` in bare repositories with a clear working-tree error.

## 1.9.1

### Patch Changes

- [#69](https://github.com/radkode/neo/pull/69) [`192c7be`](https://github.com/radkode/neo/commit/192c7be62d372f75749fd3dc6575d388768e0f7e) Thanks [@jacekradko](https://github.com/jacekradko)! - Make `neo git commit --all` include untracked files in the commit.

- [#66](https://github.com/radkode/neo/pull/66) [`6073bca`](https://github.com/radkode/neo/commit/6073bcacfa8a50386fe51de116fdbdd5c679f136) Thanks [@jacekradko](https://github.com/jacekradko)! - Fix npm global installations so the symlinked `neo` binary starts the CLI.

- [#68](https://github.com/radkode/neo/pull/68) [`25911ab`](https://github.com/radkode/neo/commit/25911ab6b62ec514fe7dd3cd476a6a7c7cd24423) Thanks [@jacekradko](https://github.com/jacekradko)! - Let repositories select a verification script and include failing output in `work ship --json` errors.

- [#70](https://github.com/radkode/neo/pull/70) [`9836932`](https://github.com/radkode/neo/commit/98369325996a5a3c01996239eae4c4741dd8b706) Thanks [@jacekradko](https://github.com/jacekradko)! - Show sanitized command and stderr details for unclassified Git failures and classified pull failures.

- [#73](https://github.com/radkode/neo/pull/73) [`75d4a41`](https://github.com/radkode/neo/commit/75d4a41511dfda7c4bde2bbea858eaf16093b8a7) Thanks [@jacekradko](https://github.com/jacekradko)! - Keep linked worktrees and their branches together during `work finish`, and reject locked targets before updating the base.

- [#72](https://github.com/radkode/neo/pull/72) [`2cb1efb`](https://github.com/radkode/neo/commit/2cb1efbb9f9b54bd0d48c3850a43fe22ca493abc) Thanks [@jacekradko](https://github.com/jacekradko)! - Make `work finish` update the base from its owning worktree without mutating unrelated caller branches.

## 1.9.0

### Minor Changes

- [#63](https://github.com/radkode/neo/pull/63) [`c0d3302`](https://github.com/radkode/neo/commit/c0d330237a8b9a6dd04d387609e933ad128d21f8) Thanks [@jacekradko](https://github.com/jacekradko)! - Add `-n` / `--no-verify` to `neo git commit`, forwarded to git on both the quick/interactive and `--ai` paths. Repositories that mandate `git commit -n` previously had to bypass neo entirely to commit.

### Patch Changes

- [#61](https://github.com/radkode/neo/pull/61) [`cce4df1`](https://github.com/radkode/neo/commit/cce4df1c13fb7e4d1fa671fcdb59590ef812147f) Thanks [@jacekradko](https://github.com/jacekradko)! - Correct the shipped neo skill's main-branch push guidance: the bypass flag is `--force-main`, not `--force`, which is not a neo flag and passes through to git as a real force-push. Adds an anti-pattern for falling back to raw git/gh when neo is installed but misbehaving.

- [#64](https://github.com/radkode/neo/pull/64) [`0a8c128`](https://github.com/radkode/neo/commit/0a8c12841a76a45fe55dae06da54e5118311b117) Thanks [@jacekradko](https://github.com/jacekradko)! - Stop reporting a rebase conflict for any git failure whose stderr merely contains "rebase". `neo git pull` on a dirty working tree now says the tree is dirty and suggests stash or commit, instead of suggesting `git rebase --continue` to people with no rebase in progress.

## 1.8.3

### Patch Changes

- [#54](https://github.com/radkode/neo/pull/54) [`0d68d2d`](https://github.com/radkode/neo/commit/0d68d2dca04a2af8ee20b6cb80fc979f6b036aea) Thanks [@jacekradko](https://github.com/jacekradko)! - Load the prettier packagejson plugin, reformat the repo, and gate formatting in CI

- [#60](https://github.com/radkode/neo/pull/60) [`66c8625`](https://github.com/radkode/neo/commit/66c86250ede765a06fc679a1a8f76b43d622e4a2) Thanks [@jacekradko](https://github.com/jacekradko)! - Use commander's public API to read registered arguments instead of casting to reach internals. No behavior change; schema and completion output are byte-identical.

## 1.8.2

### Patch Changes

- [#52](https://github.com/radkode/neo/pull/52) [`118ae60`](https://github.com/radkode/neo/commit/118ae606882ff419c2ece5e9b2a9086d8de1e18e) Thanks [@jacekradko](https://github.com/jacekradko)! - work ship now only counts changesets the branch actually adds, matching what CI checks

## 1.8.1

### Patch Changes

- [#47](https://github.com/radkode/neo/pull/47) [`111f2d2`](https://github.com/radkode/neo/commit/111f2d22f28230538c895e5723b2996b213bb762) Thanks [@jacekradko](https://github.com/jacekradko)! - Attach the originating error as `cause` at nine sites that previously rethrew a wrapped error without it, so the underlying failure is now recoverable from the thrown error. User-facing messages are unchanged. Surfaced by upgrading to eslint 10.

- [#51](https://github.com/radkode/neo/pull/51) [`830b6c4`](https://github.com/radkode/neo/commit/830b6c45f53104969a739d83f1d5637a09eab6eb) Thanks [@jacekradko](https://github.com/jacekradko)! - Update commander, @commander-js/extra-typings, execa and chalk to their next major versions. No behavior change: the breaking changes in each are Node-version floor bumps already satisfied by `engines.node`, or APIs this package does not use.

- [#45](https://github.com/radkode/neo/pull/45) [`dfc0ab6`](https://github.com/radkode/neo/commit/dfc0ab6fb3e7091ed54c9330e891e36c969ba389) Thanks [@jacekradko](https://github.com/jacekradko)! - Update 12 in-range dependencies to their latest semver-compatible versions

## 1.8.0

### Minor Changes

- [#43](https://github.com/radkode/neo/pull/43) [`a357953`](https://github.com/radkode/neo/commit/a357953b5aabe095b56a387a967e585731b4eaaf) Thanks [@jacekradko](https://github.com/jacekradko)! - Accept the full Conventional Commits type set. `perf`, `build`, `ci`, and `revert` were previously rejected, so repos that use `ci:` for workflow changes could not commit through neo at all. The list now lives in one place instead of five.

## 1.7.1

### Patch Changes

- [#40](https://github.com/radkode/neo/pull/40) [`f85efee`](https://github.com/radkode/neo/commit/f85efeec99c1fe1ed0a3ab08db9ede45948ebedb) Thanks [@jacekradko](https://github.com/jacekradko)! - Fix interactive prompts not responding to arrow keys. Migrated every prompt off the legacy `inquirer` rxjs API to the modern `@inquirer/prompts` (`select`, `confirm`, `input`, `checkbox`). The legacy list prompt in inquirer v13 ignored arrow-key navigation, so menus like the `git pull` merged-branch resolver and the `git branch`/`git stash` selectors were stuck on the default option. `inquirer` (and its rxjs/run-async dependencies) is dropped in favor of the lighter, actively maintained packages.

- [#40](https://github.com/radkode/neo/pull/40) [`f85efee`](https://github.com/radkode/neo/commit/f85efeec99c1fe1ed0a3ab08db9ede45948ebedb) Thanks [@jacekradko](https://github.com/jacekradko)! - `git pull`: auto-apply the recommended default when a merged branch's remote was deleted, instead of blocking on a prompt in non-interactive/agent environments. The deleted-remote-branch resolution now passes through `safeDefaultForNonInteractive`, matching the diverged-branch path, so agent runs switch to main and safe-delete the branch rather than stopping for input that can't be given.

## 1.7.0

### Minor Changes

- [#30](https://github.com/radkode/neo/pull/30) [`0e2d388`](https://github.com/radkode/neo/commit/0e2d388869c0aae4258dca169ee40d708d184810) Thanks [@jacekradko](https://github.com/jacekradko)! - Require Node.js >= 22.13. The toolchain (pnpm 11, vitest 4) no longer supports Node 20, so the engines field and CI now target Node 22.

## 1.6.0

### Minor Changes

- [#26](https://github.com/radkode/neo/pull/26) [`79c4cb5`](https://github.com/radkode/neo/commit/79c4cb537ef8cc3c05d202eb954e5a05c8cca339) Thanks [@jacekradko](https://github.com/jacekradko)! - Replace SQLite-backed agent context store with a JSON file. Drops the `better-sqlite3` and `@types/better-sqlite3` dependencies (and the `pnpm.onlyBuiltDependencies` native-build allowance), making `npm install` faster and friendlier on locked-down machines. The public `ContextDB` surface (`addContext`, `listContexts`, `getContext`, `removeContext`, `updateContext`, `getStats`, `close`) is unchanged. Storage moves from `.neo/agent/context.db` to `.neo/agent/contexts.json` — re-run `neo agent init` to recreate the store if you have existing data.

- [#22](https://github.com/radkode/neo/pull/22) [`3365808`](https://github.com/radkode/neo/commit/3365808c50d2e469987bea49e56a468df6853241) Thanks [@jacekradko](https://github.com/jacekradko)! - Add neo work finish: after PR merge, switch to base, pull, delete local branch and worktree, mark the agent DB work item as done

- [#28](https://github.com/radkode/neo/pull/28) [`363ae65`](https://github.com/radkode/neo/commit/363ae65b0e438bd5807230ab8c6033f24021369f) Thanks [@jacekradko](https://github.com/jacekradko)! - `neo init` now installs the bundled Claude Code skill at `~/.claude/skills/neo/SKILL.md`. No-op when `~/.claude` is absent; pass `--no-skill` to opt out, or `--force` to overwrite a divergent local copy.

- [#24](https://github.com/radkode/neo/pull/24) [`66c325f`](https://github.com/radkode/neo/commit/66c325f13238dada35971f8f2dbb0bcaf2b5a33f) Thanks [@jacekradko](https://github.com/jacekradko)! - Remove unused plugin system, DI container, and event bus infrastructure. The plugin loader never discovered any plugins in production, the container had zero call sites, and the event bus had no subscribers. Also drops `config.plugins` and `getPluginsDir()` from the config schema, and removes the stale WARP.md and ARCHITECTURE_ANALYSIS docs that documented the removed architecture.

- [#25](https://github.com/radkode/neo/pull/25) [`36f75b5`](https://github.com/radkode/neo/commit/36f75b59be4f6badf5711266d5f8388eb2a4133b) Thanks [@jacekradko](https://github.com/jacekradko)! - Round 2 cleanup: drop `ui-examples.ts` (no importers), delete stale `docs/DX_IMPROVEMENTS_ROADMAP.md`, consolidate prompt libraries by removing `@inquirer/select` and routing `promptSelect` through the existing `inquirer` package, and trim `src/core/errors` to only the surface the codebase actually consumes (`AppError`, `CommandError`, `Result<T>`, `success`/`failure`/`isFailure`). Removes `ValidationError`, `FileSystemError`, `NetworkError`, `PluginError`, `AuthenticationError`, `PermissionError`, `ConfigurationError`, `RetryStrategy`, `ErrorHandler`, `errorHandler`, `isSuccess`, `handleCommandResult*`, and unused `getUserMessage`/`getDetailedReport`/`toJSON` methods.

- [#20](https://github.com/radkode/neo/pull/20) [`9a74b89`](https://github.com/radkode/neo/commit/9a74b89694ee4b875500bf255bea8cdf7a7c7804) Thanks [@jacekradko](https://github.com/jacekradko)! - Add neo work start: create a prefixed branch (optionally in a worktree) and record the work item in the agent context DB

- [#21](https://github.com/radkode/neo/pull/21) [`549df9e`](https://github.com/radkode/neo/commit/549df9e0f7af2be50b5b80856c9db63523f80588) Thanks [@jacekradko](https://github.com/jacekradko)! - Add neo work ship: verify + changeset + push + PR for the current branch

### Patch Changes

- [#29](https://github.com/radkode/neo/pull/29) [`c8faa0c`](https://github.com/radkode/neo/commit/c8faa0cd9097fc117a01744a3ab5f41845b53529) Thanks [@jacekradko](https://github.com/jacekradko)! - Fix agent/non-interactive mode being silently disabled by the root CLI hook. Unset boolean flags were coerced to `false` and overrode the auto-detection from `CLAUDECODE`/TTY/CI, so commands like `neo git push` would still prompt under an agent. `neo git push` to main now fails fast with a clear "pass --force-main to bypass" message instead of hanging on a confirm prompt that gets swallowed as a generic "Git command failed".

- [#27](https://github.com/radkode/neo/pull/27) [`fe6c1ec`](https://github.com/radkode/neo/commit/fe6c1ec3bfcba6fcbd0be17eea8aae78a5a24e19) Thanks [@jacekradko](https://github.com/jacekradko)! - Add unit/orchestration tests for `neo work start`, `neo work ship`, `neo work finish` (29 tests). Also fix a stale success-message reference to `.neo/agent/context.db` in `work start` — the path is now `.neo/agent/contexts.json`.

## 1.5.0

### Minor Changes

- [#17](https://github.com/radkode/neo/pull/17) [`7c14aca`](https://github.com/radkode/neo/commit/7c14aca85cd303e5f724c5943411cfa92a2d872e) Thanks [@jacekradko](https://github.com/jacekradko)! - Add `neo doctor` — read-only diagnostic that checks node version (against engines.node), package managers on PATH, git identity, gh auth, Neo config file integrity, ~/.config/neo writability, and Anthropic API key presence. Exits 1 only on failures — warnings don't fail CI.

- [#19](https://github.com/radkode/neo/pull/19) [`8d5cb15`](https://github.com/radkode/neo/commit/8d5cb153a8fe937f49617a1739c37f420e93d902) Thanks [@jacekradko](https://github.com/jacekradko)! - Add `neo ai pr` — generate PR title + body from the current branch using Claude, preview, and (optionally) create via gh. Service layer refactor: `callAnthropicAPI` is now exported with configurable `maxTokens`, so new AI commands share the API/retry/cache logic.

## 1.4.0

### Minor Changes

- [#15](https://github.com/radkode/neo/pull/15) [`ddda768`](https://github.com/radkode/neo/commit/ddda768779414ade368e28bcc24791f39836a623) Thanks [@jacekradko](https://github.com/jacekradko)! - Add workflow commands: `neo sync`, `neo verify`, and `neo changeset`. `sync` rebases the current branch onto origin/<default> with auto-stash. `verify` runs build/test/lint/typecheck and reports structured pass/fail per script. `changeset` creates changeset files with an interactive prompt or fully non-interactively for agents.

## 1.3.0

### Minor Changes

- [#13](https://github.com/radkode/neo/pull/13) [`ff4185c`](https://github.com/radkode/neo/commit/ff4185c11809fece99d69a6a8fefa7286f1d58f3) Thanks [@jacekradko](https://github.com/jacekradko)! - Finish the agent-mode migration started in 1.2.0 and refresh the AI path.
  - Bump the default AI model to `claude-haiku-4-5-20251001` (configurable via `neo config set ai.model`).
  - Add prompt caching on the commit-generation system prompt so repeated `neo git commit --ai` calls reuse the cached prefix.
  - Expand `--json` coverage to `config get/set/list`, `config profile`, `git worktree add/list`, `agent init`, `agent context`, `completions install`, and more — every success path now emits `{ok, command, ...}`.
  - Replace lingering `process.exit()` calls inside command handlers with thrown errors so `runAction` produces structured JSON errors under `--json` (and reliable exit codes 1/2 otherwise).
  - Add `neo schema --markdown` so agents and docs pipelines can render the command tree without parsing JSON.
  - README rewrite: keep the human-friendly "Why Neo?" pitch, add a prominent "Agent mode" section covering flags, exit codes, environment markers, and the schema workflow.

## 1.2.0

### Minor Changes

- [#11](https://github.com/radkode/neo/pull/11) [`d043e00`](https://github.com/radkode/neo/commit/d043e00c8cb0c56f59e431a18295ed60909778da) Thanks [@jacekradko](https://github.com/jacekradko)! - feat: make the CLI agent-compatible end-to-end
  - Add global `--json`, `--yes`, `--non-interactive`, `--quiet` flags, plus matching `NEO_*` env vars. Auto-detect TTY, CI, and known agent env vars (`CLAUDECODE`, `CURSOR_AGENT`, `AIDER`, …).
  - Route all diagnostic output (`logger`, `ui.*`, spinners) to stderr; reserve stdout for data. Banner and update-check now suppress in agent/JSON/quiet/CI modes.
  - Every interactive prompt now honors `--yes` (auto-accept safe defaults) or fails fast with exit code 2 and a structured `NonInteractiveError` that names the flag an agent should pass next time. Destructive defaults (force-delete, main-branch push, unmerged branch removal) require explicit opt-in.
  - Commands emit structured JSON on stdout under `--json` via `emitJson` / `emitError` helpers, including error code/category/severity/suggestions.
  - New `neo schema` command dumps an OpenCLI-style JSON description of every command, option, argument, exit code, and env var — the self-describing surface agents use for discovery.
  - Top-level `--help` and every leaf command gain an `Examples:` section with agent-friendly invocations.

## 1.1.2

### Patch Changes

- [#9](https://github.com/radkode/neo/pull/9) [`54b27f3`](https://github.com/radkode/neo/commit/54b27f3ac2a85a8b4e57f4f6e53aab5f9e8133e5) Thanks [@jacekradko](https://github.com/jacekradko)! - Handle "Cannot fast-forward to multiple branches" error in `neo git pull` by retrying with an explicit branch name instead of erroring out

## 1.1.1

### Patch Changes

- [#7](https://github.com/radkode/neo/pull/7) [`5dc745d`](https://github.com/radkode/neo/commit/5dc745db12ab8864c987dbe6955ac6374578bae3) Thanks [@jacekradko](https://github.com/jacekradko)! - Fix git pull to fetch latest changes after switching to main when remote branch is deleted

## 1.1.0

### Minor Changes

- [#6](https://github.com/radkode/neo/pull/6) [`430e9d6`](https://github.com/radkode/neo/commit/430e9d61240d21b0a30fa32748b6dfb5151eeb0c) Thanks [@jacekradko](https://github.com/jacekradko)! - Add git worktree management commands for managing multiple working directories.

  New commands:
  - `neo git worktree list` - List all worktrees with status
  - `neo git worktree add <branch>` - Create worktree for a branch
  - `neo git worktree remove <path>` - Remove a worktree
  - `neo git worktree switch` - Interactive worktree switcher with clipboard copy

### Patch Changes

- [#4](https://github.com/radkode/neo/pull/4) [`d8104f1`](https://github.com/radkode/neo/commit/d8104f1ae3c41ae59d73d2ffd94135719950f924) Thanks [@jacekradko](https://github.com/jacekradko)! - Improve unit test coverage from 29% to 64% with comprehensive tests for core infrastructure, utilities, commands, and services.

## 1.0.1

### Patch Changes

- [#2](https://github.com/radkode/neo/pull/2) [`82a6ffb`](https://github.com/radkode/neo/commit/82a6ffbfb823e6109655e6a47eda4fcd565e9969) Thanks [@jacekradko](https://github.com/jacekradko)! - Fix git push to pass through unknown options to git (e.g., --force-with-lease)

## 1.0.0

### Major Changes

- [`0b0f618`](https://github.com/radkode/neo/commit/0b0f61845fe2907c0af7a017c0ceac723f3d3c09) Thanks [@jacekradko](https://github.com/jacekradko)! - Open source release with clean git history and full OSS documentation

### Minor Changes

- [`e6a358c`](https://github.com/radkode/neo/commit/e6a358c1d07b55445fe91ebeac6318e435087d47) Thanks [@jacekradko](https://github.com/jacekradko)! - Add plugin system for extending CLI functionality
  - Load local ESM plugins from ~/.config/neo/plugins/
  - Support lifecycle hooks (beforeCommand, afterCommand, onError, onExit)
  - Plugin commands automatically registered with CLI
  - Configuration options for enabling/disabling plugins

### Patch Changes

- [`45cc421`](https://github.com/radkode/neo/commit/45cc42112b6952e3072706c2aef5c142dc509774) Thanks [@jacekradko](https://github.com/jacekradko)! - Fix `neo git push` to accept positional arguments like standard git push

  The command now supports:
  - `neo git push -u origin branch-name`
  - `neo git push origin branch-name`
  - `neo git push` (defaults to origin + current branch)

  Previously, `--set-upstream` expected a single branch value, but git uses it as a flag with separate remote and branch arguments.

## 0.16.0

### Minor Changes

- [#79](https://github.com/radkode/neo/pull/79) [`ce8617f`](https://github.com/radkode/neo/commit/ce8617f640b25e7cbd6bd44de4baf715ff684798) Thanks [@jacekradko](https://github.com/jacekradko)! - Add compact banner redesign with gradient styling and GitHub PR creation command

- [#78](https://github.com/radkode/neo/pull/78) [`4b5e48c`](https://github.com/radkode/neo/commit/4b5e48c7357c3bf883ca0df43d69ec12ac8e4878) Thanks [@jacekradko](https://github.com/jacekradko)! - Add configuration profiles support for managing multiple config presets

### Patch Changes

- [#76](https://github.com/radkode/neo/pull/76) [`75f84d9`](https://github.com/radkode/neo/commit/75f84d989f41f07bfeceed26cd010a3cf224702c) Thanks [@jacekradko](https://github.com/jacekradko)! - Fix update notification not showing when using `--no-banner` flag

## 0.15.0

### Minor Changes

- [#74](https://github.com/radkode/neo/pull/74) [`634895a`](https://github.com/radkode/neo/commit/634895aee6b75c7e9d07ebc913e6da6637e4c734) Thanks [@jacekradko](https://github.com/jacekradko)! - Add AI configuration management via `neo config` command
  - Add `neo config set ai.apiKey` to securely store Anthropic API key
  - Store secrets in separate `~/.config/neo/secrets.json` with restricted permissions (0600)
  - API key is masked in output (shows only last 4 characters)
  - Support interactive masked input when setting API key without value
  - Add `ai` section to config with `enabled` and `model` settings
  - AI service now reads from secrets file first, falls back to ANTHROPIC_API_KEY env var

## 0.14.0

### Minor Changes

- [#72](https://github.com/radkode/neo/pull/72) [`640ea39`](https://github.com/radkode/neo/commit/640ea39950b4bcc4b7d4c837606774401ba37921) Thanks [@jacekradko](https://github.com/jacekradko)! - Add AI-powered commit message generation with `neo git commit --ai`
  - Generates conventional commit messages using Claude API (claude-3-haiku)
  - Analyzes staged diff and repository context (recent commits, branch name)
  - Shows preview with options to commit, edit in wizard, regenerate, or cancel
  - Requires ANTHROPIC_API_KEY environment variable

## 0.13.0

### Minor Changes

- [#71](https://github.com/radkode/neo/pull/71) [`23b4c1b`](https://github.com/radkode/neo/commit/23b4c1bbe14549ab08c9129a2541b70ed4bb45e0) Thanks [@jacekradko](https://github.com/jacekradko)! - Add interactive git stash management commands

  New commands:
  - `neo git stash` - Save changes to stash with interactive naming
  - `neo git stash list` - List stashes with interactive selection
  - `neo git stash show [n]` - Show stash contents with optional diff
  - `neo git stash apply [n]` - Apply stash with conflict detection
  - `neo git stash pop [n]` - Apply and remove stash
  - `neo git stash drop [n]` - Remove stash with confirmation

  Features:
  - Visual stash list with timestamps and branch info
  - Interactive selection for all operations
  - Conflict detection before applying
  - Confirmation prompts for destructive operations
  - Support for untracked files and keep-index options

### Patch Changes

- [#69](https://github.com/radkode/neo/pull/69) [`fd65a4f`](https://github.com/radkode/neo/commit/fd65a4f6b78ca01289059ca7c51a54d0d11d3a4b) Thanks [@jacekradko](https://github.com/jacekradko)! - Refactor ContextDB to use async factory pattern with sync methods
  - Made constructor private, moved initialization to static `create()` factory
  - Converted all DB methods from async to sync (better-sqlite3 is synchronous)
  - Removed unnecessary `ready` promise and `ensureReady()` calls
  - Updated all callers to use sync method signatures

## 0.12.0

### Minor Changes

- [#65](https://github.com/radkode/neo/pull/65) [`73a96b1`](https://github.com/radkode/neo/commit/73a96b1e72f7169fef3a5b6fd241375f14ce98be) Thanks [@jacekradko](https://github.com/jacekradko)! - Implement ILogger interface in logger.ts
  - Logger class now implements the ILogger interface from core/interfaces
  - Added setLevel/getLevel methods for proper log level management
  - Added optional context parameter to debug, info, warn, error, success methods
  - Log messages are now filtered based on the configured log level
  - Maintained backwards compatibility with setVerbose method

- [#67](https://github.com/radkode/neo/pull/67) [`93d8091`](https://github.com/radkode/neo/commit/93d8091f752f9b5b5a9832b3e121a2c559d031eb) Thanks [@jacekradko](https://github.com/jacekradko)! - Adopt Result<T> pattern and shared git error utilities
  - Refactored git/push, git/pull, git/commit, git/branch to return Result<void>
  - Commands now use `success()` and `failure()` helpers from core/errors
  - Replaced direct `process.exit()` calls with Result-based error handling
  - Added shared `git-errors.ts` utility module with GitError class and error detection
  - Extracted common error patterns (not a repo, auth, network, conflicts, etc.)
  - Consistent error reporting with suggestions across all git commands

## 0.11.6

### Patch Changes

- [#60](https://github.com/radkode/neo/pull/60) [`a3381ad`](https://github.com/radkode/neo/commit/a3381ad7ccffb4260201b0c49c67b6e8778ee7d6) Thanks [@jacekradko](https://github.com/jacekradko)! - fix: remove provenance for private repository compatibility

## 0.11.5

### Patch Changes

- [#58](https://github.com/radkode/neo/pull/58) [`96209d1`](https://github.com/radkode/neo/commit/96209d160f3ae959ad50f173a1711fbba8ec342c) Thanks [@jacekradko](https://github.com/jacekradko)! - fix: create .npmrc file explicitly for npm authentication in CI

- [#58](https://github.com/radkode/neo/pull/58) [`96209d1`](https://github.com/radkode/neo/commit/96209d160f3ae959ad50f173a1711fbba8ec342c) Thanks [@jacekradko](https://github.com/jacekradko)! - fix: configure pnpm for npm registry authentication in CI

## 0.11.4

### Patch Changes

- [#56](https://github.com/radkode/neo/pull/56) [`281d772`](https://github.com/radkode/neo/commit/281d7728c9232222c12cb0917a03d3d7ff1e36e5) Thanks [@jacekradko](https://github.com/jacekradko)! - fix: configure pnpm for npm registry authentication in CI

## 0.11.3

### Patch Changes

- [#54](https://github.com/radkode/neo/pull/54) [`b47d77c`](https://github.com/radkode/neo/commit/b47d77c416d2b4efe45710b868e774d6716baa3f) Thanks [@jacekradko](https://github.com/jacekradko)! - fix: use NODE_AUTH_TOKEN for npm authentication in CI

- [#54](https://github.com/radkode/neo/pull/54) [`b47d77c`](https://github.com/radkode/neo/commit/b47d77c416d2b4efe45710b868e774d6716baa3f) Thanks [@jacekradko](https://github.com/jacekradko)! - fix: configure npm trusted publishing with provenance

## 0.11.2

### Patch Changes

- [#52](https://github.com/radkode/neo/pull/52) [`d22c1c5`](https://github.com/radkode/neo/commit/d22c1c50859a6bf099995b197996f43ba701cfd3) Thanks [@jacekradko](https://github.com/jacekradko)! - fix: configure npm trusted publishing with provenance

## 0.11.1

### Patch Changes

- [#50](https://github.com/radkode/neo/pull/50) [`b265714`](https://github.com/radkode/neo/commit/b265714ebfab8c15d115914a6276a1853600f108) Thanks [@jacekradko](https://github.com/jacekradko)! - Fix GitHub Actions release workflow permissions to allow Changesets to create release PRs

- [#49](https://github.com/radkode/neo/pull/49) [`06e7f8a`](https://github.com/radkode/neo/commit/06e7f8ab89f915a6bf85154b2d0d9139f0dcb818) Thanks [@jacekradko](https://github.com/jacekradko)! - Configured NPM trusted publisher for automated releases

## 0.11.0

### Minor Changes

- [#46](https://github.com/radkode/neo/pull/46) [`bc3c4dc`](https://github.com/radkode/neo/commit/bc3c4dcfdad28f1fc8b53d7a71b3a5a2356f4a4c) Thanks [@jacekradko](https://github.com/jacekradko)! - Initialize beads functionality

### Patch Changes

- [#48](https://github.com/radkode/neo/pull/48) [`aa2583d`](https://github.com/radkode/neo/commit/aa2583d17fda1c169c6ffd0b9c1e18bbc592518e) Thanks [@jacekradko](https://github.com/jacekradko)! - Streamline CLI output styling with reduced color palette
  - Reduce color palette from 7 to 4 semantic colors (primary, success, error, muted)
  - Simplify banner gradient from 6 colors to 3 blue shades
  - Update info() and step() to use muted gray for cleaner output
  - Unify logger to use Colors constant for consistent styling

## 0.10.3

### Patch Changes

- [#44](https://github.com/radkode/neo/pull/44) [`95d6e67`](https://github.com/radkode/neo/commit/95d6e6742cc8f03063eed3cde43f5e75e4c2df3f) Thanks [@jacekradko](https://github.com/jacekradko)! - Fixing an issue with multiple choice prompt

## 0.10.2

### Patch Changes

- [#42](https://github.com/radkode/neo/pull/42) [`41de441`](https://github.com/radkode/neo/commit/41de441086afa5f9c989a541038bc0ad20606fea) Thanks [@jacekradko](https://github.com/jacekradko)! - Fix Select component

## 0.10.1

### Patch Changes

- [#40](https://github.com/radkode/neo/pull/40) [`b5d2817`](https://github.com/radkode/neo/commit/b5d28173c6b59515f4e129f9e8f0aef28fdb2b8b) Thanks [@jacekradko](https://github.com/jacekradko)! - chore: update dependencies and package manager pin

## 0.10.0

### Minor Changes

- [#39](https://github.com/radkode/neo/pull/39) [`1ec42f7`](https://github.com/radkode/neo/commit/1ec42f7cfe1529c13664b2ef31a930ddb0f05d77) Thanks [@jacekradko](https://github.com/jacekradko)! - Add periodic npm version checks and show upgrade prompt before commands.

### Patch Changes

- [#37](https://github.com/radkode/neo/pull/37) [`cf73dda`](https://github.com/radkode/neo/commit/cf73ddaa78dfc089927fdda5f28a709e37948751) Thanks [@jacekradko](https://github.com/jacekradko)! - Improve git push/pull divergence handling UX and cover flows with tests.

## 0.9.2

### Patch Changes

- [#35](https://github.com/radkode/neo/pull/35) [`f63fabf`](https://github.com/radkode/neo/commit/f63fabf4106157818b615114ed4085d88e9199ea) Thanks [@jacekradko](https://github.com/jacekradko)! - Fix Node.js v22 compatibility:
  - Update JSON import syntax from `assert` to `with`
  - Replace `sqlite3` with `better-sqlite3` for better native binary support and reliability
  - `better-sqlite3` provides prebuilt binaries for all major platforms and Node.js versions

## 0.9.1

### Patch Changes

- [#33](https://github.com/radkode/neo/pull/33) [`c6f1970`](https://github.com/radkode/neo/commit/c6f1970ad2931684e4008ef2275820c3dcfb75f7) Thanks [@jacekradko](https://github.com/jacekradko)! - Fix Node.js v22 compatibility by updating JSON import syntax from `assert` to `with`

## 0.9.0

### Minor Changes

- [#29](https://github.com/radkode/neo/pull/29) [`59146b3`](https://github.com/radkode/neo/commit/59146b326085752b37727020c9abba307d4b2f8e) Thanks [@jacekradko](https://github.com/jacekradko)! - Adding agent command

- [#32](https://github.com/radkode/neo/pull/32) [`2554cf7`](https://github.com/radkode/neo/commit/2554cf7c78d9273f388f60073cc5a70cd04c0d4e) Thanks [@jacekradko](https://github.com/jacekradko)! - Added git commit command

## 0.8.0

### Minor Changes

- [#27](https://github.com/radkode/neo/pull/27) [`3695a9d`](https://github.com/radkode/neo/commit/3695a9d8e26d3c782eed4ed5e90c3f2f879cf34c) Thanks [@jacekradko](https://github.com/jacekradko)! - Added git branch command

## 0.7.0

### Minor Changes

- [#26](https://github.com/radkode/neo/pull/26) [`e3bda6d`](https://github.com/radkode/neo/commit/e3bda6d494fd3f07d16a6af1edeb405d5f15912e) Thanks [@jacekradko](https://github.com/jacekradko)! - Enhancing the git pull command to handle common scenarios

- [#24](https://github.com/radkode/neo/pull/24) [`adc6564`](https://github.com/radkode/neo/commit/adc656444b6ba767e21fa4186818f241b64b0212) Thanks [@jacekradko](https://github.com/jacekradko)! - Added zod validation for command inputs

## 0.6.1

### Patch Changes

- [#22](https://github.com/radkode/neo/pull/22) [`1dda7c7`](https://github.com/radkode/neo/commit/1dda7c784614e7b629b482acdc6206e45ff4c494) Thanks [@jacekradko](https://github.com/jacekradko)! - Better handling of missing branches in git pull

## 0.6.0

### Minor Changes

- [#17](https://github.com/radkode/neo/pull/17) [`9192cc5`](https://github.com/radkode/neo/commit/9192cc518ee13628621be50d8938394aedf6338c) Thanks [@jacekradko](https://github.com/jacekradko)! - Update config command and add slim banner

- [#20](https://github.com/radkode/neo/pull/20) [`55aa05d`](https://github.com/radkode/neo/commit/55aa05dd21658f5362e531aa9ec7ac8f9482b220) Thanks [@jacekradko](https://github.com/jacekradko)! - Improve banner look and feel

- [#21](https://github.com/radkode/neo/pull/21) [`69a402f`](https://github.com/radkode/neo/commit/69a402fd4177a1246b9da94ce1f3d0dce4c635b6) Thanks [@jacekradko](https://github.com/jacekradko)! - Streamline the CLI UI output

## 0.5.0

### Minor Changes

- [#15](https://github.com/radkode/neo/pull/15) [`b562b0e`](https://github.com/radkode/neo/commit/b562b0e9bec35e4330dba6e666ab257e3f66f613) Thanks [@jacekradko](https://github.com/jacekradko)! - Added alias command to set up local dev environment

## 0.4.0

### Minor Changes

- [#13](https://github.com/radkode/neo/pull/13) [`c8c4fa3`](https://github.com/radkode/neo/commit/c8c4fa3aec4339b5fa519de0b425986ba12965a3) Thanks [@jacekradko](https://github.com/jacekradko)! - Adding Update and Git Pull commands

## 0.3.0

### Minor Changes

- [#6](https://github.com/radkode/neo/pull/6) [`873efe5`](https://github.com/radkode/neo/commit/873efe5494413a58c85b2677e428d0e2c00dfb22) Thanks [@jacekradko](https://github.com/jacekradko)! - Implement git push internals

## 0.2.0

### Minor Changes

- # Neo CLI Framework Improvements

  ## 🚀 Enhanced Git Push Command
  - **Improved main branch protection**: Replaced hard blocking with user-friendly confirmation prompts
  - **Better UX**: Interactive confirmation using inquirer with helpful guidance
  - **Graceful handling**: Exit with success code when user cancels instead of error code
  - **Preserved safety**: Still encourages best practices while allowing flexibility for legitimate cases

  ## 🔧 Build & Development Experience
  - **Fixed path aliases**: Added tsc-alias integration to properly resolve TypeScript path aliases in compiled output
  - **Better CLI behavior**: Running `neo` without arguments now shows help with success exit code instead of error
  - **Improved version handling**: Fixed version command to exit cleanly without errors
  - **Smart banner display**: Banner now hidden for help/version commands for cleaner output

  ## 📦 Changeset Integration
  - **Added changeset support**: Integrated @changesets/cli for semantic versioning
  - **GitHub integration**: Configured changelog generation with GitHub links
  - **Release workflow**: Added comprehensive scripts for version management and publishing
  - **Documentation**: Updated README with detailed versioning and release workflow instructions

  This release significantly improves the developer experience with better error handling, cleaner output, and a more flexible git workflow while maintaining safety best practices.
