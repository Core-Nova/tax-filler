# detekt-rules

Custom detekt rules that enforce the [code guidelines](../../docs/engineering/code-guidelines.md).
Currently one rule, `NoLocalFunction`: reports a named `fun` declared inside another function body
(lambdas are fine). It is registered under the rule set `taxfiller` and switched on in
`config/detekt/detekt.yml`.

The module applies no convention plugin on purpose, so it is independent of `buildSrc` conventions.
Every Kotlin module gets it through `detektPlugins(project(":tools:detekt-rules"))` in the
`taxfiller.kotlin-library` convention plugin.

- Test: `.\gradlew.bat :tools:detekt-rules:test`
- Use: `.\gradlew.bat detekt` (also part of `check`); regenerate baselines with `.\gradlew.bat detektBaseline`
  (the baseline may only shrink)
- Thresholds: `config/detekt/detekt.yml` (LongMethod 120, NestedBlockDepth 4, LongParameterList 6 / 8)
