---
'@radkode/neo': minor
---

`neo gh pr create` and `neo pr` no longer post the repository's PR template as the PR body under `--yes`, `--json` or in non-interactive runs unless you pass the new `--use-template` flag. Template lookup now skips templates that are symlinks, resolve outside the repository, or are larger than 64 KiB, so a cloned repository cannot make neo publish a local file in a PR body.
