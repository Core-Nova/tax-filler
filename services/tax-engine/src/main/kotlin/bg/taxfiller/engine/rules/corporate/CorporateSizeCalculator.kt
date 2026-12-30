package bg.taxfiller.engine.rules.corporate

import bg.taxfiller.engine.model.CorporateAudit
import bg.taxfiller.engine.model.CorporateSizeComputed
import bg.taxfiller.engine.model.CorporateSizeInput
import bg.taxfiller.engine.model.CorporateSizeYear
import bg.taxfiller.engine.model.CorporateYearEnd
import bg.taxfiller.engine.model.RuleFinding
import java.math.BigDecimal

/** The size category of an entity and its audit duty (TX13). A category changes after two years in a row on the other side of a limit. */
class CorporateSizeCalculator(
    private val pack: CorporatePack,
) {
    private val rules = pack.parts.sizes
    private val sizes = rules.sizes

    /** [input] has the tax year and only years right before it, each once. */
    fun compute(input: CorporateSizeInput): CorporateSizeComputed {
        val ends = input.years.sortedBy { it.year }
        val own = ends.map(::ownSize)
        val category = categories(own, input.category?.let(::indexOf) ?: own.first())
        val current = sizes[category[own.lastIndex]]
        val audit = audit(input, ends.last(), current)
        val unaudited = input.entityKind == rules.simplified.entityKind && !audit.required
        val simplified = unaudited && ends.last().netSales <= rules.simplified.netSales
        return CorporateSizeComputed(
            category = current.category,
            name = current.name,
            nextYearCategory = sizes[category.last()].category,
            prepares = if (simplified) rules.simplified.prepares else current.prepares,
            publishes = if (unaudited) rules.simplified.publishes else current.publishes,
            years = ends.mapIndexed { i, end -> CorporateSizeYear(end.year, sizes[own[i]].category, sizes[category[i]].category) },
            audit = audit,
            legalRef = rules.legalRef,
            findings = findings(input),
            topics = setOf(CorporateTopics.SIZE, input.entityKind),
        )
    }

    private fun indexOf(category: String): Int = sizes.indexOfFirst { it.category == category }

    /** The first category whose limits the year end keeps. */
    private fun ownSize(end: CorporateYearEnd): Int =
        sizes.indexOfFirst {
            it.limits == null ||
                passed(it.limits, end).size < it.limits.passes
        }

    /**
     * The category of each year and, last, of the year after them: two years in a row above or below move it, from the third on. When
     * the two are in different categories the last one decides (ЗСч чл. 20, ал. 2).
     */
    private fun categories(
        own: List<Int>,
        first: Int,
    ): List<Int> =
        (1..own.size).fold(listOf(first)) { soFar, year ->
            val before = soFar.last()
            val two = own.subList(maxOf(year - 2, 0), year)
            soFar +
                when {
                    two.size < 2 -> before
                    two.all { it > before } || two.all { it < before } -> two.last()
                    else -> before
                }
        }

    private fun passed(
        limits: CorporateLimits,
        end: CorporateYearEnd,
        financing: BigDecimal? = null,
    ): List<String> =
        listOfNotNull(
            "assets".takeIf { end.assets > limits.assets },
            "netSales".takeIf { end.netSales > limits.netSales },
            "staff".takeIf { limits.staff != null && end.staff > limits.staff },
            "financingReceived".takeIf { limits.financing != null && financing != null && financing > limits.financing },
        )

    private fun audit(
        input: CorporateSizeInput,
        end: CorporateYearEnd,
        size: CorporateSizeDef,
    ): CorporateAudit {
        val rule = rules.audit
        val asSmall = if (size.category == rule.category) passed(rule.small, end) else emptyList()
        val asBenefit = if (benefits(input)) passed(rule.publicBenefit, end, input.financingReceived) else emptyList()
        val always = size.auditAlways || input.publicInterest || (benefits(input) && input.adoptionMediation)
        val required = always || asSmall.size >= rule.small.passes || asBenefit.size >= rule.publicBenefit.passes
        return CorporateAudit(
            required = required,
            passed = (asSmall + asBenefit).distinct(),
            explanation = if (required) rule.requiredText else rule.notRequiredText,
            legalRef = rule.legalRef,
        )
    }

    private fun benefits(input: CorporateSizeInput): Boolean = input.publicBenefit && input.entityKind == rules.audit.publicBenefitKind

    private fun findings(input: CorporateSizeInput): List<RuleFinding> =
        listOfNotNull(
            pack.book.finding(CorporateRules.SIZE_HISTORY_SHORT, field = "years").takeIf {
                input.years.size < HISTORY &&
                    input.category == null
            },
            pack.book.finding(CorporateRules.SIZE_FINANCING_MISSING, field = "financingReceived").takeIf {
                benefits(input) && !input.adoptionMediation && input.financingReceived == null
            },
        )

    private companion object {
        /** The tax year and the two before it, which decide its category. */
        const val HISTORY = 3
    }
}
