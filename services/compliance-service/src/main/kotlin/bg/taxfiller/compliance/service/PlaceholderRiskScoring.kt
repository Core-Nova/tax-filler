package bg.taxfiller.compliance.service

import bg.taxfiller.compliance.model.RiskAnswers
import bg.taxfiller.compliance.model.RiskRatings
import bg.taxfiller.compliance.model.RiskResult
import bg.taxfiller.compliance.model.RiskScoring
import java.util.Locale

/**
 * The demo's risk scoring (`riskOf`), a placeholder `[verify]` until the weights and thresholds are checked against
 * ЗМИП and its rules: a main country other than Bulgaria 2, a cash-intensive business 2, a politically exposed person
 * 3, a complex ownership structure 2; 4 or more is `high`, 2 or more `medium`, else `low`. The reasons are the answer
 * keys that added to the score.
 */
class PlaceholderRiskScoring : RiskScoring {
    override fun rate(answers: RiskAnswers): RiskResult {
        val weights =
            listOf(
                COUNTRY to if (answers.country.uppercase(Locale.ROOT) != HOME_COUNTRY) FOREIGN else 0,
                CASH to if (answers.cash == YES) CASH_WEIGHT else 0,
                PEP to if (answers.pep == YES) PEP_WEIGHT else 0,
                OWNERS to if (answers.owners == COMPLEX) OWNERS_WEIGHT else 0,
            ).filter { it.second > 0 }
        val score = weights.sumOf { it.second }
        val rating =
            when {
                score >= HIGH_FROM -> RiskRatings.HIGH
                score >= MEDIUM_FROM -> RiskRatings.MEDIUM
                else -> RiskRatings.LOW
            }
        return RiskResult(rating, weights.map { it.first })
    }

    private companion object {
        const val COUNTRY = "country"
        const val CASH = "cash"
        const val PEP = "pep"
        const val OWNERS = "owners"
        const val HOME_COUNTRY = "BG"
        const val YES = "yes"
        const val COMPLEX = "complex"
        const val FOREIGN = 2
        const val CASH_WEIGHT = 2
        const val PEP_WEIGHT = 3
        const val OWNERS_WEIGHT = 2
        const val HIGH_FROM = 4
        const val MEDIUM_FROM = 2
    }
}
