---
'@radkode/neo': patch
---

`neo update` now updates the global install it is running from, using the package manager that installed it, instead of picking one from the current directory's lockfile. A pnpm install is no longer duplicated by `npm install -g`, an npm install under nvm updates its own prefix, and a linked development checkout is refused. The update installs the exact checked version from an empty directory, then warns when the `neo` on your PATH still reports an older version.
