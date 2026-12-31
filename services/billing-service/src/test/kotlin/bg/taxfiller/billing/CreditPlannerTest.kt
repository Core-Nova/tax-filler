package bg.taxfiller.billing

import bg.taxfiller.billing.model.CreditAsk
import bg.taxfiller.billing.model.CreditPlan
import bg.taxfiller.billing.model.CreditTooHighException
import bg.taxfiller.billing.model.LineCredit
import bg.taxfiller.billing.model.ValidationFailedException
import bg.taxfiller.billing.service.CreditPlanner
import com.fasterxml.jackson.databind.ObjectMapper
import com.fasterxml.jackson.databind.node.ObjectNode
import io.kotest.assertions.throwables.shouldThrow
import io.kotest.matchers.collections.shouldContainExactly
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import java.math.BigDecimal
import java.util.UUID

/** V50: what a credit note takes of an invoice's lines and what is left after it; pure arithmetic. */
class CreditPlannerTest {
    private val json = ObjectMapper()
    private val first = UUID.randomUUID()
    private val second = UUID.randomUUID()

    /** An invoice of lines (id, net, VAT, rate). */
    private fun invoice(vararg lines: List<Any>): ObjectNode =
        json.valueToTree(
            mapOf(
                "currency" to "EUR",
                "lines" to lines.map { (id, net, vat, rate) -> mapOf("id" to id, "net" to net, "vat" to vat, "vatRate" to rate) },
            ),
        )

    private fun figures(plan: CreditPlan) = plan.parts.map { it.net.toPlainString() to it.vat.toPlainString() }

    private fun amount(total: String) = CreditAsk.Amount(BigDecimal(total))

    private fun line(
        id: UUID,
        net: String?,
    ) = CreditAsk.Lines(listOf(LineCredit(id, net?.let(::BigDecimal))))

    @Test
    fun `a discount with VAT splits at the line's rate and frees no extra work`() {
        val plan = CreditPlanner.plan(invoice(listOf(first, "200.00", "40.00", "20")), amount("60.00"))
        figures(plan) shouldContainExactly listOf("50.00" to "10.00")
        plan.full shouldBe false
        plan.freedLines shouldBe emptySet()
    }

    @Test
    fun `credits in part add up to exactly the invoice, to the last cent`() {
        var data = invoice(listOf(first, "33.33", "6.67", "20"), listOf(second, "0.01", "0.00", "20"))
        var credited = BigDecimal.ZERO
        repeat(3) {
            val plan = CreditPlanner.plan(data, amount("13.33"))
            plan.full shouldBe false
            credited += plan.total
            data = CreditPlanner.entered(data, plan, UUID.randomUUID())
        }
        shouldThrow<CreditTooHighException> { CreditPlanner.plan(data, amount("0.03")) }
        val rest = CreditPlanner.plan(data, amount("0.02"))
        rest.full shouldBe true
        (credited + rest.total).compareTo(BigDecimal("40.01")) shouldBe 0
        data = CreditPlanner.entered(data, rest, UUID.randomUUID())
        data["credited"]["amount"].asText() shouldBe "40.01"
        data["creditNoteIds"].size() shouldBe 4
        shouldThrow<CreditTooHighException> { CreditPlanner.plan(data, amount("0.01")) }
    }

    @Test
    fun `a named line is credited in part, then its rest, and only then is it finished`() {
        var data = invoice(listOf(first, "100.00", "20.00", "20"), listOf(second, "50.00", "0.00", "0"))
        val part = CreditPlanner.plan(data, line(first, "30.00"))
        figures(part) shouldContainExactly listOf("30.00" to "6.00")
        part.freedLines shouldBe emptySet()
        data = CreditPlanner.entered(data, part, UUID.randomUUID())
        shouldThrow<CreditTooHighException> { CreditPlanner.plan(data, line(first, "70.01")) }
        val rest = CreditPlanner.plan(data, line(first, null))
        figures(rest) shouldContainExactly listOf("70.00" to "14.00")
        rest.freedLines shouldBe setOf(first)
        rest.full shouldBe false
        data = CreditPlanner.entered(data, rest, UUID.randomUUID())
        shouldThrow<CreditTooHighException> { CreditPlanner.plan(data, line(first, null)) }
        CreditPlanner.plan(data, line(second, null)).full shouldBe true
    }

    @Test
    fun `an amount over lines of two rates must name the lines, unless it is everything`() {
        val data = invoice(listOf(first, "100.00", "20.00", "20"), listOf(second, "50.00", "0.00", "0"))
        shouldThrow<ValidationFailedException> { CreditPlanner.plan(data, amount("10.00")) }
        CreditPlanner.plan(data, amount("170.00")).full shouldBe true
        shouldThrow<ValidationFailedException> { CreditPlanner.plan(data, line(UUID.randomUUID(), "1.00")) }
        shouldThrow<ValidationFailedException> { CreditPlanner.plan(data, line(first, "0.00")) }
        val twice = CreditAsk.Lines(listOf(LineCredit(first, BigDecimal.ONE), LineCredit(first, BigDecimal.ONE)))
        shouldThrow<ValidationFailedException> { CreditPlanner.plan(data, twice) }
    }

    @Test
    fun `a discount line on the invoice lowers what may be credited`() {
        val data = invoice(listOf(first, "100.00", "20.00", "20"), listOf(second, "-10.00", "-2.00", "20"))
        shouldThrow<CreditTooHighException> { CreditPlanner.plan(data, amount("108.01")) }
        shouldThrow<CreditTooHighException> { CreditPlanner.plan(data, line(first, null)) }
        shouldThrow<CreditTooHighException> { CreditPlanner.plan(data, line(second, null)) }
        shouldThrow<CreditTooHighException> { CreditPlanner.plan(data, line(first, "-5.00")) }
        val part = CreditPlanner.plan(data, amount("107.00"))
        part.total.compareTo(BigDecimal("107.00")) shouldBe 0
        val rest = CreditPlanner.plan(CreditPlanner.entered(data, part, UUID.randomUUID()), CreditAsk.Rest)
        rest.total.compareTo(BigDecimal("1.00")) shouldBe 0
    }
}
