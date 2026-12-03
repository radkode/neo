---
'@radkode/neo': minor
---

Add `neo git worktree prune`: lists linked worktrees whose work is already preserved (merged into the default branch, patch-equivalent, or contained in a merged or closed PR) and removes them with `--yes`, deleting their local branches. Dirty, untracked, locked, in-use, open-PR and out-of-repository worktrees are kept.
