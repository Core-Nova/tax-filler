# Config

Repository-wide tool configuration.

| Path | Used by |
| --- | --- |
| `detekt/detekt.yml` | detekt in every Kotlin module (thresholds from the [code guidelines](../docs/engineering/code-guidelines.md), custom rule set `taxfiller`, see [tools/detekt-rules](../tools/detekt-rules/README.md)) |

Other tool configs stay at the root by convention: `eslint.config.mjs` with `eslint-suppressions.json`
(the ESLint baseline), `tsconfig.base.json`, `settings.gradle.kts`. Index of every document:
[docs/README.md](../docs/README.md).
