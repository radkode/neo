---
'@radkode/neo': patch
---

`neo git worktree prune` keeps a worktree that holds another worktree under its path. Removing the parent used to delete the nested one as ignored files, skipping its own dirty, locked, in-use and open-PR checks. When some removals fail, `--json` now prints one document (with `ok: false` and the `failed` list) and exits 1, instead of following it with a second error object.
