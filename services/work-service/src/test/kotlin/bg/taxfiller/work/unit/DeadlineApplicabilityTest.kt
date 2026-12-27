package bg.taxfiller.work.unit

import bg.taxfiller.work.model.RuleCondition
import bg.taxfiller.work.model.RuleDeadline
import bg.taxfiller.work.model.ServiceTerms
import bg.taxfiller.work.service.DeadlineApplicability
import io.kotest.matchers.collections.shouldBeEmpty
import io.kotest.matchers.collections.shouldContainExactly
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import java.time.LocalDate

/** TX02: which deadlines of a pack surely apply to an entity and which only may, by the services of its jobs alone. */
class DeadlineApplicabilityTest {
    private val sales = RuleCondition("net_sales", "gt", "130000.00")
    private val trader = RuleCondition("entity_kind", "eq", "sole_trader")
    private val notTrader = RuleCondition("entity_kind", "ne", "sole_trader")

    private fun rule(
        key: String,
        services: Map<String, ServiceTerms>,
        vararg conditions: RuleCondition,
    ) = RuleDeadline(key, services.keys, "2031", LocalDate.parse("2032-06-30"), conditions = conditions.toList(), services = services)

    private fun kinds(vararg kinds: String) = ServiceTerms(kinds.toSet())

    private val both = mapOf("self_insured" to kinds("person", "sole_trader"))
    private val pack =
        DeadlineApplicability(
            listOf(
                rule("monthly", both),
                rule("for_person", both, notTrader),
                rule("for_trader", both, trader),
                rule("return", mapOf("sole_trader_return" to kinds("sole_trader"))),
                rule("stock", mapOf("stock_accounting" to kinds("company", "sole_trader")), sales),
                rule("discount", mapOf("personal_return" to kinds("person"))).copy(optional = true),
                rule("inactive", mapOf("no_activity" to kinds("company"))).copy(once = true),
                rule(
                    "declaration",
                    mapOf(
                        "payroll" to kinds("company", "sole_trader"),
                        "civil_contracts" to ServiceTerms(setOf("company"), listOf(RuleCondition("individuals_paid", "eq", "true"))),
                    ),
                ),
            ),
        )

    private fun sure(vararg services: String) = pack.of(services.toSet()).applies.map { it.ruleKey }

    private fun possible(vararg services: String) = pack.of(services.toSet()).possible.associate { it.deadline.ruleKey to it.conditions }

    @Test
    fun `an old pack without conditions gives every deadline of the services`() {
        val old = DeadlineApplicability(listOf(RuleDeadline("vat", setOf("vat_monthly"), "2031-01", LocalDate.parse("2031-02-14"))))
        old.of(setOf("vat_monthly")).applies.map { it.ruleKey } shouldContainExactly listOf("vat")
        old.of(setOf("payroll")).applies.shouldBeEmpty()
    }

    @Test
    fun `the entity kind is decided only when the services leave one kind`() {
        sure("self_insured") shouldContainExactly listOf("monthly")
        possible("self_insured") shouldBe mapOf("for_person" to listOf(notTrader), "for_trader" to listOf(trader))
        sure("self_insured", "sole_trader_return") shouldContainExactly listOf("monthly", "for_trader", "return")
        possible("self_insured", "sole_trader_return") shouldBe emptyMap()
        // two services for different kinds contradict each other: nothing is known
        possible("self_insured", "no_activity").keys shouldBe setOf("for_person", "for_trader", "inactive")
    }

    @Test
    fun `an unknown fact, an optional deadline and one that comes once are possible, never sure`() {
        sure("stock_accounting", "personal_return", "no_activity").shouldBeEmpty()
        possible("stock_accounting") shouldBe mapOf("stock" to listOf(sales))
        possible("personal_return") shouldBe mapOf("discount" to emptyList())
        possible("no_activity") shouldBe mapOf("inactive" to emptyList())
    }

    @Test
    fun `a service that brings a deadline without conditions wins over one that asks`() {
        possible("civil_contracts").keys shouldBe setOf("declaration")
        sure("civil_contracts", "payroll") shouldContainExactly listOf("declaration")
        possible("civil_contracts", "payroll") shouldBe emptyMap()
    }
}
