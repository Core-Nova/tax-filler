package bg.taxfiller.jurisdictions.bg.y2026

import bg.taxfiller.jurisdiction.CaseDocumentItem
import bg.taxfiller.jurisdictions.bg.model.Computation
import bg.taxfiller.jurisdictions.bg.model.Severity
import bg.taxfiller.jurisdictions.bg.y2026.Cases.answers
import bg.taxfiller.jurisdictions.bg.y2026.Cases.codes
import bg.taxfiller.jurisdictions.bg.y2026.Cases.compute
import bg.taxfiller.jurisdictions.bg.y2026.Cases.input
import io.kotest.matchers.collections.shouldBeEmpty
import io.kotest.matchers.shouldBe
import io.kotest.matchers.string.shouldContain
import org.junit.jupiter.api.Test

/** L3-02: the places of чл. 13, ал. 1, т. 1 are shared out over all the sales of the year. */
class PropertyExemptionsTest {
    private fun deed(
        id: String,
        gain: String,
        holding: String,
        home: Boolean = true,
    ) = CaseDocumentItem(
        id,
        "notary_deed",
        "TYPED",
        mapOf(
            "sale_price" to (gain.toBigDecimal() + BASE.toBigDecimal()).toPlainString(),
            "acquisition_cost" to BASE,
            "holding" to holding,
            "home" to if (home) "yes" else "no",
        ),
    )

    private fun sold(
        onlyHome: String?,
        vararg items: CaseDocumentItem,
    ): Computation {
        val own = listOfNotNull("P1" to listOf("realestate"), "P2" to "3to5", "P3" to "yes", onlyHome?.let { "P3A" to it })
        return compute(input(answers(listOf("sale"), *own.toTypedArray()), items.toList()))
    }

    @Test
    fun `a home held over five years leaves the place for a home to one held over three, in any order`() {
        val older = deed("a", "50000.00", "gt5")
        val newer = deed("b", "30000.00", "3to5")
        listOf("yes", "no", null).forEach { answer ->
            val c = sold(answer, older, newer)
            c.transfers.map { it.exemption } shouldBe listOf("property_over_5y", "home_over_3y")
            c.tax.due.toPlainString() shouldBe "0.00"
            c.issues.shouldBeEmpty()
            sold(answer, newer, older).tax.due.toPlainString() shouldBe "0.00"
        }
    }

    @Test
    fun `of two homes with the same right the first entry is exempt and the person is told which and why to ask`() {
        val c = sold("no", deed("a", "30000.00", "3to5"), deed("b", "20000.00", "3to5"))
        c.transfers.map { it.exemption } shouldBe listOf("home_over_3y", null)
        c.tax.due.toPlainString() shouldBe "1800.00"
        val issue = c.issues.single()
        issue.code shouldBe "sale_exemption_choice"
        issue.severity shouldBe Severity.WARNING
        issue.refs shouldBe listOf("item:a", "item:b")
        issue.text.en shouldContain "not taxed are № 1 (130000.00 EUR), taxed are № 2 (120000.00 EUR)"
        issue.text.bg shouldContain "счетоводител"
        // not the best choice in silence: the other order gives the other result, with the same warning
        val other = sold("no", deed("b", "20000.00", "3to5"), deed("a", "30000.00", "3to5"))
        other.tax.due.toPlainString() shouldBe "2700.00"
        other.codes() shouldBe listOf("sale_exemption_choice")
    }

    @Test
    fun `another home that is not entered may have used the place, and the person is asked to enter it`() {
        val c = sold("no", deed("a", "50000.00", "3to5"))
        c.tax.due.toPlainString() shouldBe "4500.00"
        c.codes() shouldBe listOf("sale_other_home_missing")
        sold("no", deed("a", "50000.00", "3to5"), deed("b", "10000.00", "lt3", home = false)).codes() shouldBe
            listOf("sale_other_home_missing")
    }

    @Test
    fun `a sale with no right to any place is no choice`() {
        val c = sold("yes", deed("a", "30000.00", "3to5"), deed("b", "20000.00", "lt3"))
        c.transfers.map { it.exemption } shouldBe listOf("home_over_3y", null)
        c.issues.shouldBeEmpty()
    }

    private companion object {
        const val BASE = "100000.00"
    }
}
