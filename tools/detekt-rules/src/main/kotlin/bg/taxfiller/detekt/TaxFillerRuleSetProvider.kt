package bg.taxfiller.detekt

import io.gitlab.arturbosch.detekt.api.Config
import io.gitlab.arturbosch.detekt.api.RuleSet
import io.gitlab.arturbosch.detekt.api.RuleSetProvider

/** Registers the project's own detekt rules under the `taxfiller` rule set id. */
class TaxFillerRuleSetProvider : RuleSetProvider {
    override val ruleSetId: String = "taxfiller"

    override fun instance(config: Config): RuleSet = RuleSet(ruleSetId, listOf(NoLocalFunction(config)))
}
