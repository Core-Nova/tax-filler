# Rule pack 2026: changelog

One entry per released version and per change of a golden result (`src/test/resources/golden/2026/*.yaml`).
`pnpm rulepacks:golden` fails when a golden case was changed or deleted and this file was not changed in the same
change (rule and details: services/tax-engine/README.md, "Released versions"). Newest first.

## 2026.0.12

- First snapshot in `history/2026.0.12/` with its checksum in `history/manifest.json` (PV17). No rule or golden result
  changed. Earlier versions of this year were not snapshotted; their answers stay valid under the key rules of
  SKILL.md, "Pack versions (QX04)".
