# Tax-law skills, per country

Engineering reference for each country's tax law, not legal advice; items marked `[verify]` must be checked against
primary sources before a rule ships. One folder per country, named by the lower-case ISO 3166-1 alpha-2 code, with one
folder per topic (`<cc>/<topic>/SKILL.md`):

| Country  | Start here                                  |
| -------- | ------------------------------------------- |
| Bulgaria | [bg/tax-overview](bg/tax-overview/SKILL.md) |

Country-neutral material (none yet) would stay at this level. Adding a country starts with its skills here:
[adding-a-country](../../docs/engineering/adding-a-country.md). The skill names (`name:` in the front matter) keep the
country prefix (`bg-tax-overview`).

**Moved in CY22.** The Bulgarian topics were `skills/tax-law/bg-<topic>` and are now `skills/tax-law/bg/<topic>`.
Comments inside released rule packs (`services/tax-engine/src/main/resources/rulepacks/BG/2026`, including `history/`)
still use the old path `skills/tax-law/bg-<topic>`: the pack checksum covers those files' bytes, so they are not
rewritten. Read `bg-<topic>` there as `bg/<topic>`.
