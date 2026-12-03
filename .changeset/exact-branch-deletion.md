---
'@radkode/neo': patch
---

`neo work finish` and `neo git branch` cleanup no longer force-delete a branch on a guess. They delete an unmerged-looking branch only when its exact local tip is contained in the base or in the head of a PR merged into the base, and re-check the tip right before deleting. A branch that gained commits after its PR merged, reuses an old PR's name, was merged into another base, or merely resembles a commit on main is now kept (`work finish` asks for `--force`; cleanup skips it).
