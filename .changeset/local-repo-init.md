---
"@repostem/engine": major
---

`initializeRepo` now requires a `mode`. Add `mode: 'db'` to existing database calls or use `mode: 'local'` to initialize without persistence. Local initialization returns an undefined `repoId` and omits `migrationResult`. Switching to local mode clears database settings from the config without touching the database. `resetPersistence` rejects local mode.
