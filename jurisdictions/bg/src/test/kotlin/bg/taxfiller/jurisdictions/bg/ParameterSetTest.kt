package bg.taxfiller.jurisdictions.bg

import io.kotest.matchers.collections.shouldContainAll
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Test
import java.math.BigDecimal
import java.time.LocalDate

class ParameterSetTest {
    private val set = ParameterSet.parse(TestPacks.file(ParameterSet.FILE))

    private fun p(
        key: String,
        value: String? = "1",
        provisional: Boolean = false,
        from: String? = null,
        to: String? = null,
    ) = Parameter(
        key,
        value?.let {
            BigDecimal(it)
        },
        null,
        null,
        "percent",
        "ЗДДФЛ чл. 1",
        provisional,
        from?.let { LocalDate.parse(it) },
        to?.let { LocalDate.parse(it) },
    )

    @Test
    fun `the 2026 file is in euro and every entry has an article`() {
        set.currency shouldBe "EUR"
        set.taxYear shouldBe 2026
        set.parameters.all { it.article.isNotBlank() } shouldBe true
        set.get("rate.annual").value shouldBe BigDecimal("10")
    }

    @Test
    fun `the numbers of the draft for 2027 are read the same way (TX26)`() {
        val next = ParameterSet.parse(requireNotNull(TestPack(2027).read(ParameterSet.FILE)))
        next.currency shouldBe "EUR"
        next.taxYear shouldBe 2027
        next.parameters.all { it.article.isNotBlank() } shouldBe true
        next.get("relief.children.one").value shouldBe BigDecimal("5000.00")
    }

    @Test
    fun `the amounts of 2026 are confirmed, and what is our reading of the act stays provisional`() {
        // read in the NRA handbook on ЗДДФЛ 2026 and in ЗБДОО 2026 (L3-18)
        listOf(
            "relief.working_capacity.amount",
            "relief.children.one",
            "relief.children.two",
            "relief.children.three_plus",
            "relief.children_disabled.amount",
            "relief.home_repair.cap",
            "relief.mortgage.principal_cap",
            "credit.cashless.rate",
            "credit.cashless.cap",
            "discount.rate",
            "discount.cap",
            "selfinsured.income.min",
            "selfinsured.income.max",
        ).forEach { key ->
            set.parameters
                .filter { it.key == key }
                .map { it.provisional }
                .toSet() shouldBe setOf(false)
        }
        val provisional =
            listOf("relief.order", "relief.blocked_by_public_debts", "selfinsured.employment_cap", "selfinsured.employment_minimum")
        set.parameters.filter { it.provisional }.map { it.key } shouldContainAll provisional
        // the children amounts of 2026 rest on the State Budget Act, not on чл. 22в alone
        set.get("relief.children.one").article shouldBe "ЗДДФЛ чл. 22в; § 3 ПЗР ЗДБРБ 2026"
        set.get("relief.children.one").value shouldBe BigDecimal("3067.75")
        // the expense rates per income code are the code table of Appendix 3 (2025 edition), not provisional
        listOf("301", "3011", "302", "303", "304", "305", "3061", "306", "307", "401", "402", "403").forEach {
            set.get("expense.code.$it").provisional shouldBe false
        }
        set.get("expense.code.3061").value shouldBe BigDecimal("40")
    }

    @Test
    fun `an entry with no value must be provisional`() {
        assertThrows(IllegalArgumentException::class.java) { ParameterSet(2026, "EUR", listOf(p("a", value = null))) }
        ParameterSet(2026, "EUR", listOf(p("a", value = null, provisional = true)))
    }

    @Test
    fun `a negative number, an unknown unit and a repeated key are refused`() {
        assertThrows(IllegalArgumentException::class.java) { ParameterSet(2026, "EUR", listOf(p("a", value = "-1"))) }
        assertThrows(IllegalArgumentException::class.java) { ParameterSet(2026, "EUR", listOf(p("a").copy(unit = "dollars"))) }
        assertThrows(IllegalArgumentException::class.java) { ParameterSet(2026, "EUR", listOf(p("a"), p("a", value = "2"))) }
    }

    @Test
    fun `a money parameter is in the pack's currency, whatever that currency is (CY06)`() {
        ParameterSet(2026, "EUR", listOf(p("a").copy(unit = "EUR")))
        ParameterSet(2025, "BGN", listOf(p("a").copy(unit = "BGN")))
        ParameterSet(2026, "USD", listOf(p("a").copy(unit = "USD")))
        assertThrows(IllegalArgumentException::class.java) { ParameterSet(2026, "EUR", listOf(p("a").copy(unit = "BGN"))) }
        assertThrows(IllegalArgumentException::class.java) { ParameterSet(2025, "BGN", listOf(p("a").copy(unit = "EUR"))) }
    }

    @Test
    fun `a number that changes during the year is picked by date`() {
        val dated = ParameterSet(2026, "EUR", listOf(p("m", "1", from = "2026-01-01", to = "2026-07-31"), p("m", "2", from = "2026-08-01")))
        dated.get("m", LocalDate.parse("2026-03-01")).value shouldBe BigDecimal("1")
        dated.get("m", LocalDate.parse("2026-08-01")).value shouldBe BigDecimal("2")
    }

    @Test
    fun `a reader remembers only the provisional parameters it was asked for`() {
        val reader = ParameterReader(set)
        reader.number("rate.annual")
        reader.article("relief.order")
        reader.provisionalUsed() shouldBe emptyList()
        reader.number("employment.seafarer_base_percent")
        reader.numberOrNull("relief.children_disabled.amount") shouldBe BigDecimal("6135.50")
        reader.list("relief.order")
        reader.provisionalUsed() shouldBe listOf("employment.seafarer_base_percent", "relief.order")
    }
}
