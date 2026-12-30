package bg.taxfiller.jurisdictions.bg.y2026

import bg.taxfiller.jurisdiction.CaseDocumentItem
import bg.taxfiller.jurisdictions.bg.model.Computation
import bg.taxfiller.jurisdictions.bg.y2026.Cases.answers
import bg.taxfiller.jurisdictions.bg.y2026.Cases.codes
import bg.taxfiller.jurisdictions.bg.y2026.Cases.compute
import bg.taxfiller.jurisdictions.bg.y2026.Cases.input
import io.kotest.matchers.collections.shouldBeEmpty
import io.kotest.matchers.collections.shouldContain
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test

/** DX14: the share sold, the acquisition basis, instalments (code 502) and the holding period from the deed's dates. */
class PropertySalesTest {
    private fun deed(
        id: String,
        vararg fields: Pair<String, String>,
    ) = CaseDocumentItem(id, "notary_deed", "TYPED", fields.toMap())

    private fun sold(vararg items: CaseDocumentItem): Computation =
        compute(input(answers(listOf("sale"), "P1" to listOf("realestate"), "P2" to "lt3", "P3" to "no"), items.toList()))

    @Test
    fun `an inherited property is exempt whatever the holding period and uses no slot`() {
        val c =
            compute(
                input(
                    answers(listOf("sale"), "P1" to listOf("realestate")),
                    listOf(
                        deed("i", "sale_price" to "90000.00", "acquired_by" to "inheritance", "holding" to "lt3"),
                        deed("a", "sale_price" to "60000.00", "acquisition_cost" to "50000.00", "holding" to "gt5"),
                        deed("b", "sale_price" to "60000.00", "acquisition_cost" to "50000.00", "holding" to "gt5"),
                        deed("c", "sale_price" to "60000.00", "acquisition_cost" to "40000.00", "holding" to "gt5"),
                    ),
                ),
            )
        c.transfers.map { it.exemption } shouldBe listOf("inherited", "property_over_5y", "property_over_5y", null)
        c.transfers[0].exemptGain.toPlainString() shouldBe "90000.00"
        // c: 20000 - 10% = 18000
        c.totalBase.toPlainString() shouldBe "18000.00"
        c.steps.single { it.id == "transfer.tr-1" }.article shouldBe "ЗДДФЛ чл. 13, ал. 1, т. 26"
        // three properties for two places: the person is told which ones were taken (L3-02)
        c.codes() shouldBe listOf("sale_exemption_choice")
    }

    @Test
    fun `a restituted property is exempt like an inherited one`() {
        sold(deed("r", "sale_price" to "50000.00", "acquired_by" to "restitution"))
            .transfers
            .single()
            .exemption shouldBe "inherited"
    }

    @Test
    fun `a gift has an acquisition price of zero and a typed price is not used`() {
        val c = sold(deed("g", "sale_price" to "50000.00", "acquisition_cost" to "30000.00", "acquired_by" to "gift"))
        val t = c.transfers.single()
        t.cost.toPlainString() shouldBe "0.00"
        t.gain.toPlainString() shouldBe "50000.00"
        // 50000 - 10% = 45000
        c.totalBase.toPlainString() shouldBe "45000.00"
        c.codes() shouldBe listOf("sale_gift_cost_zero")
        sold(deed("g", "sale_price" to "50000.00", "acquired_by" to "gift")).codes().shouldBeEmpty()
    }

    @Test
    fun `the share applies to price and cost`() {
        val c = sold(deed("h", "sale_price" to "200000.00", "acquisition_cost" to "120000.00", "share" to "1/2"))
        val t = c.transfers.single()
        t.proceeds.toPlainString() shouldBe "100000.00"
        t.cost.toPlainString() shouldBe "60000.00"
        // 40000 - 4000 = 36000
        t.taxable?.toPlainString() shouldBe "36000.00"
        c.totalBase.toPlainString() shouldBe "36000.00"
        sold(deed("h", "sale_price" to "200000.00", "acquisition_cost" to "120000.00", "share" to "50%"))
            .totalBase
            .toPlainString() shouldBe "36000.00"
        // a third: 100000.00 / 3 = 33333.33 and 60000.00 / 3 = 20000.00; 13333.33 - 1333.33 = 12000.00
        sold(deed("t", "sale_price" to "100000.00", "acquisition_cost" to "60000.00", "share" to "1/3"))
            .totalBase
            .toPlainString() shouldBe "12000.00"
    }

    @Test
    fun `a share that cannot be read stops the sale`() {
        listOf("abc", "0", "3/2", "120").forEach {
            val c = sold(deed("x", "sale_price" to "1000.00", "acquisition_cost" to "500.00", "share" to it))
            c.codes() shouldBe listOf("sale_share_invalid")
            c.transfers.shouldBeEmpty()
        }
    }

    @Test
    fun `a price paid in instalments taxes the part of the gain received in the year (code 502)`() {
        val c =
            sold(
                deed(
                    "p",
                    "sale_price" to "100000.00",
                    "acquisition_cost" to "60000.00",
                    "instalments" to "true",
                    "received_in_year" to "40000.00",
                ),
            )
        val t = c.transfers.single()
        t.code shouldBe "502"
        t.received?.toPlainString() shouldBe "40000.00"
        t.statutoryExpenses?.toPlainString() shouldBe "4000.00"
        // (40000 - 4000) x 40000 / 100000 = 14400
        t.taxable?.toPlainString() shouldBe "14400.00"
        val income = c.incomes.single()
        income.gross.toPlainString() shouldBe "40000.00"
        income.statutoryExpenses.toPlainString() shouldBe "25600.00"
        c.totalBase.toPlainString() shouldBe "14400.00"
        c.steps.single { it.id == "transfer.tr-1" }.article shouldBe "ЗДДФЛ чл. 33, ал. 7"
    }

    @Test
    fun `code 502 typed means instalments, and the part received is required`() {
        val c = sold(deed("p", "sale_price" to "100000.00", "acquisition_cost" to "60000.00", "income_code" to "502"))
        c.codes() shouldBe listOf("item_field_missing")
        c.transfers.shouldBeEmpty()
        val over =
            sold(
                deed(
                    "p",
                    "sale_price" to "100000.00",
                    "acquisition_cost" to "60000.00",
                    "income_code" to "502",
                    "received_in_year" to "120000.00",
                ),
            )
        over.codes() shouldBe listOf("sale_received_above_price")
        over.totalBase.toPlainString() shouldBe "36000.00"
    }

    @Test
    fun `an exempt sale paid in instalments taxes nothing`() {
        val c =
            sold(
                deed(
                    "p",
                    "sale_price" to "100000.00",
                    "acquired_by" to "inheritance",
                    "instalments" to "true",
                    "received_in_year" to "40000.00",
                ),
            )
        c.transfers.single().exemption shouldBe "inherited"
        c.totalBase.toPlainString() shouldBe "0.00"
    }

    private fun held(
        bought: String,
        soldOn: String,
    ) = compute(
        input(
            answers(listOf("sale"), "P1" to listOf("realestate"), "P3" to "no"),
            listOf(
                deed(
                    "d",
                    "sale_price" to "80000.00",
                    "acquisition_cost" to "50000.00",
                    "acquisition_date" to bought,
                    "sale_date" to soldOn,
                ),
            ),
        ),
    ).transfers.single().exemption

    @Test
    fun `the holding period follows from the two dates when the deed gives them`() {
        held("2021-03-01", "2026-03-02") shouldBe "property_over_5y"
        // exactly five years is not "more than five years"
        held("2021-03-01", "2026-03-01") shouldBe null
    }

    @Test
    fun `a cost from before 1998 is flagged for the price index update`() {
        val c =
            sold(
                deed(
                    "o",
                    "sale_price" to "80000.00",
                    "acquisition_cost" to "1000.00",
                    "acquisition_date" to "1995-06-01",
                    "holding" to "lt3",
                ),
            )
        c.codes() shouldContain "sale_cost_before_1998"
    }
}
