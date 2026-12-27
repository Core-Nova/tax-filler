package bg.taxfiller.practice.unit

import bg.taxfiller.catalogue.ClasspathServiceCatalogues
import bg.taxfiller.practice.model.EntityFacts
import bg.taxfiller.practice.service.SuggestionRules
import io.kotest.matchers.collections.shouldContainAll
import io.kotest.matchers.collections.shouldContainExactly
import io.kotest.matchers.collections.shouldNotContainAnyOf
import org.junit.jupiter.api.Test

/** Which services the Bulgarian catalogue proposes for which facts (TX04). */
class SuggestionRulesTest {
    private val rules = ClasspathServiceCatalogues().of("BG")!!.services.mapNotNull { s -> s.suggest?.let { s.key to it } }

    private fun suggested(facts: EntityFacts) = rules.filter { SuggestionRules.fits(it.second, facts) }.map { it.first }

    @Test
    fun `a person gets the annual return only`() {
        suggested(EntityFacts("person", null, null, false)) shouldContainExactly listOf("personal_return")
    }

    @Test
    fun `VAT and employees decide only when they are known`() {
        val known = suggested(EntityFacts("company", true, 3, false))
        known shouldContainAll listOf("annual_accounts", "bookkeeping_monthly", "vat_monthly", "payroll", "employer_annual_reports")
        suggested(EntityFacts("company", null, null, false)) shouldNotContainAnyOf listOf("vat_monthly", "payroll", "no_activity")
        suggested(EntityFacts("company", false, 0, false)) shouldNotContainAnyOf listOf("vat_monthly", "payroll")
    }

    @Test
    fun `a dormant company gets only the no-activity declaration`() {
        suggested(EntityFacts("company", true, 3, true)) shouldContainExactly listOf("no_activity")
    }

    @Test
    fun `what is not known is said, except for a person's employees and a dormant company`() {
        val asked = rules.map { it.second }
        SuggestionRules.missing(EntityFacts("company", null, null, false), asked) shouldContainExactly listOf("vatRegistered", "employees")
        SuggestionRules.missing(EntityFacts("person", true, null, false), asked) shouldContainExactly emptyList()
        SuggestionRules.missing(EntityFacts("company", null, null, true), asked) shouldContainExactly emptyList()
    }
}
