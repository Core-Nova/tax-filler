package bg.taxfiller.jurisdictions.bg.y2026

import bg.taxfiller.jurisdiction.CaseDocumentItem
import bg.taxfiller.jurisdictions.bg.model.Computation
import bg.taxfiller.jurisdictions.bg.model.IncomeCategory
import bg.taxfiller.jurisdictions.bg.model.MissingKind
import bg.taxfiller.jurisdictions.bg.model.Severity
import bg.taxfiller.jurisdictions.bg.model.TransferKind
import bg.taxfiller.jurisdictions.bg.y2026.Cases.answers
import bg.taxfiller.jurisdictions.bg.y2026.Cases.calculate
import bg.taxfiller.jurisdictions.bg.y2026.Cases.codes
import bg.taxfiller.jurisdictions.bg.y2026.Cases.compute
import bg.taxfiller.jurisdictions.bg.y2026.Cases.input
import io.kotest.matchers.collections.shouldBeEmpty
import io.kotest.matchers.collections.shouldContain
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test

private fun deed(
    id: String,
    price: String,
    cost: String,
    vararg more: Pair<String, String>,
) = CaseDocumentItem(id, "notary_deed", "TYPED", mapOf("sale_price" to price, "acquisition_cost" to cost) + more)

private fun lot(
    id: String,
    proceeds: String,
    cost: String,
    vararg more: Pair<String, String>,
) = CaseDocumentItem(id, "broker_statement", "TYPED", mapOf("proceeds" to proceeds, "cost" to cost) + more)

private fun property(
    holding: String,
    home: Boolean,
    items: List<CaseDocumentItem>,
): Computation {
    val own = mutableListOf<Pair<String, Any?>>("P1" to listOf("realestate"), "P2" to holding, "P3" to if (home) "yes" else "no")
    if (home) own += "P3A" to "yes"
    return compute(input(answers(listOf("sale"), *own.toTypedArray()), items))
}

private fun shares(vararg items: CaseDocumentItem) = compute(input(answers(listOf("sale"), "P1" to listOf("securities")), items.toList()))

class SalesStepsTest {
    @Test
    fun `a property held under three years is taxed on the gain after the statutory deduction`() {
        val c = property("lt3", true, listOf(deed("d1", "150000.00", "100000.00")))
        val t = c.transfers.single()
        t.kind shouldBe TransferKind.REAL_ESTATE
        t.gain.toPlainString() shouldBe "50000.00"
        t.exemption shouldBe null
        val income = c.incomes.single()
        income.category shouldBe IncomeCategory.TRANSFER
        income.appendix shouldBe "5"
        income.gross.toPlainString() shouldBe "150000.00"
        income.statutoryExpenses.toPlainString() shouldBe "105000.00"
        income.taxable.toPlainString() shouldBe "45000.00"
        c.tax.due.toPlainString() shouldBe "4500.00"
        t.code shouldBe "501"
        t.statutoryExpenses?.toPlainString() shouldBe "5000.00"
        t.taxable?.toPlainString() shouldBe "45000.00"
        c.verify shouldContain "sale.code.realestate"
        c.issues.shouldBeEmpty()
    }

    @Test
    fun `a loss on a property is reported and taxes nothing`() {
        val c = property("lt3", false, listOf(deed("d1", "80000.00", "100000.00")))
        c.transfers
            .single()
            .gain
            .toPlainString() shouldBe "-20000.00"
        c.totalBase.toPlainString() shouldBe "0.00"
        c.tax.due.toPlainString() shouldBe "0.00"
    }

    @Test
    fun `one home held over three years is exempt, a second home needs five years`() {
        val one = property("3to5", true, listOf(deed("d1", "150000.00", "100000.00")))
        one.transfers.single().exemption shouldBe "home_over_3y"
        one.transfers
            .single()
            .exemptGain
            .toPlainString() shouldBe "50000.00"
        one.totalBase.toPlainString() shouldBe "0.00"
        one.incomes.shouldBeEmpty()
        // P3A "no": another home was sold this year, so the home exemption is already used
        val answered = answers(listOf("sale"), "P1" to listOf("realestate"), "P2" to "3to5", "P3" to "yes", "P3A" to "no")
        val second = compute(input(answered, listOf(deed("d1", "150000.00", "100000.00"))))
        second.transfers.single().exemption shouldBe null
        second.totalBase.toPlainString() shouldBe "45000.00"
    }

    @Test
    fun `without an answer for the holding period a property cannot be told exempt`() {
        val c = compute(input(answers(listOf("sale"), "P1" to listOf("realestate")), listOf(deed("d1", "1000.00", "500.00"))))
        c.codes() shouldContain "answer_missing"
    }

    @Test
    fun `several properties use the exemption slots in order and the rest is taxed`() {
        val items =
            listOf(
                deed("a", "100000.00", "80000.00", "holding" to "gt5", "home" to "yes"),
                deed("b", "60000.00", "50000.00", "holding" to "gt5"),
                deed("c", "60000.00", "50000.00", "holding" to "gt5"),
                deed("d", "60000.00", "40000.00", "holding" to "gt5"),
                deed("e", "30000.00", "20000.00", "holding" to "gt5", "land" to "yes"),
                deed("f", "10000.00", "5000.00", "holding" to "lt3"),
            )
        val c = compute(input(answers(listOf("sale"), "P1" to listOf("realestate")), items))
        c.transfers.map { it.exemption } shouldBe
            listOf("home_over_3y", "property_over_5y", "property_over_5y", null, "land_over_5y", null)
        // d: 20000 - 10% = 18000; f: 5000 - 10% = 4500
        c.totalBase.toPlainString() shouldBe "22500.00"
    }

    @Test
    fun `a property with a missing price is not computed and the gap is listed`() {
        val item = CaseDocumentItem("d1", "notary_deed", "TYPED", mapOf("acquisition_cost" to "1000.00"))
        val answered = answers(listOf("sale"), "P1" to listOf("realestate"), "P2" to "lt3", "P3" to "no")
        val calc = calculate(input(answered, listOf(item)))
        calc.computation.issues
            .single { it.code == "item_field_missing" }
            .severity shouldBe Severity.ERROR
        calc.missingDetails.single().kind shouldBe MissingKind.DETAIL
        calc.missingDetails.single().key shouldBe "notary_deed.sale_price"
    }

    @Test
    fun `a taxed property with no deed raises an issue, an exempt one does not`() {
        property("lt3", false, emptyList()).codes() shouldBe listOf("sale_item_missing")
        property("gt5", false, emptyList()).codes().shouldBeEmpty()
    }

    @Test
    fun `shares on a regulated EU or EEA market are exempt and still reported`() {
        val c = shares(lot("l1", "12000.00", "8000.00", "regulated_market" to "true"))
        c.transfers.single().exemption shouldBe "regulated_market"
        c.transfers
            .single()
            .exemptGain
            .toPlainString() shouldBe "4000.00"
        c.incomes.shouldBeEmpty()
        c.totalBase.toPlainString() shouldBe "0.00"
        c.issues.shouldBeEmpty()
    }

    @Test
    fun `gains and losses of the year offset, 10 percent expenses come off the net, and a net loss taxes nothing`() {
        val c =
            shares(
                lot("l1", "20000.00", "12000.00"),
                lot("l2", "5000.00", "9000.00"),
                lot("l3", "3000.00", "1000.00", "regulated_market" to "true"),
            )
        // 8000 gain - 4000 loss = 4000; less 10% = 3600
        c.incomes
            .single()
            .taxable
            .toPlainString() shouldBe "3600.00"
        c.totalBase.toPlainString() shouldBe "3600.00"
        val table = c.securities!!
        table.rows.map { it.code } shouldBe listOf("508")
        table.gains.toPlainString() shouldBe "8000.00"
        table.losses.toPlainString() shouldBe "4000.00"
        table.net.toPlainString() shouldBe "4000.00"
        table.expenses.toPlainString() shouldBe "400.00"
        table.taxable.toPlainString() shouldBe "3600.00"
        c.verify shouldContain "sale.code.financial"
        val loss = shares(lot("l1", "5000.00", "9000.00"), lot("l2", "2000.00", "1000.00"))
        loss.totalBase.toPlainString() shouldBe "0.00"
        loss.securities!!.expenses.toPlainString() shouldBe "0.00"
        loss.tax.due.toPlainString() shouldBe "0.00"
    }

    @Test
    fun `a loss on an exempt market does not offset a taxed gain`() {
        val c = shares(lot("l1", "10000.00", "4000.00"), lot("l2", "1000.00", "9000.00", "regulated_market" to "true"))
        c.totalBase.toPlainString() shouldBe "5400.00"
    }

    @Test
    fun `each asset kind has its code and losses of one code offset gains of another`() {
        val c =
            shares(
                lot("s", "10000.00", "6000.00", "asset_kind" to "shares"),
                lot("c", "2000.00", "5000.00", "asset_kind" to "crypto"),
                lot("f", "1500.00", "1000.00", "asset_kind" to "forex"),
                lot("d", "800.00", "300.00", "asset_kind" to "derivatives"),
            )
        c.transfers.map { it.code } shouldBe listOf("508", "5082", "509", "508")
        val rows = c.securities!!.rows
        rows.map { it.code } shouldBe listOf("508", "5082", "509")
        rows[0].gains.toPlainString() shouldBe "4500.00"
        rows[1].losses.toPlainString() shouldBe "3000.00"
        // 4000 + 500 + 500 - 3000 = 2000; less 10% = 1800
        c.totalBase.toPlainString() shouldBe "1800.00"
    }

    @Test
    fun `the regulated market exemption covers shares and government securities, not crypto, currency or company bonds`() {
        val c =
            shares(
                lot("s", "3000.00", "1000.00", "asset_kind" to "shares", "regulated_market" to "true"),
                lot("g", "1200.00", "1000.00", "asset_kind" to "government_bonds", "regulated_market" to "true"),
                lot("c", "3000.00", "1000.00", "asset_kind" to "crypto", "regulated_market" to "true"),
                lot("b", "1500.00", "1000.00", "asset_kind" to "bonds", "regulated_market" to "true"),
            )
        c.transfers.map { it.exemption } shouldBe listOf("regulated_market", "regulated_market", null, null)
        c.issues.filter { it.code == "regulated_market_not_exempt" }.map { it.refs } shouldBe listOf(listOf("item:c"), listOf("item:b"))
        // 2000 + 500 = 2500; less 10% = 2250
        c.totalBase.toPlainString() shouldBe "2250.00"
    }

    @Test
    fun `a typed code is used without a kind, and a code against the kind is a warning`() {
        shares(lot("x", "2000.00", "1000.00", "income_code" to "509")).transfers.single().code shouldBe "509"
        val mismatch = shares(lot("x", "2000.00", "1000.00", "asset_kind" to "crypto", "income_code" to "508"))
        mismatch.transfers.single().code shouldBe "5082"
        mismatch.codes() shouldBe listOf("sale_code_mismatch")
        shares(lot("x", "2000.00", "1000.00", "trade_date" to "2025-12-30")).codes() shouldBe listOf("item_year_mismatch")
    }

    @Test
    fun `shares with no statement, or in another currency, are not computed`() {
        shares().codes() shouldBe listOf("sale_item_missing")
        val usd = shares(lot("l1", "1000.00", "500.00", "currency" to "USD"))
        usd.codes() shouldBe listOf("sale_currency_not_converted")
        usd.totalBase.toPlainString() shouldBe "0.00"
        shares(lot("l1", "1000.00", "500.00", "currency" to "eur")).codes().shouldBeEmpty()
    }

    @Test
    fun `a vehicle held over a year is exempt, one held less or something else goes to an accountant`() {
        compute(input(answers(listOf("sale"), "P1" to listOf("vehicle"), "P6" to "yes"))).codes().shouldBeEmpty()
        compute(input(answers(listOf("sale"), "P1" to listOf("vehicle"), "P6" to "no"))).codes() shouldBe listOf("sales_needs_accountant")
    }

    @Test
    fun `sale items without a sale answer are not used`() {
        val rent = answers(listOf("rent"), "R1" to "1", "R2" to "individual", "R3" to "100.00", "R4" to "none", "R5" to "no")
        compute(input(rent, listOf(lot("l1", "1.00", "0.00")))).codes() shouldBe listOf("income_item_unused")
    }

    @Test
    fun `sales carry provenance on the income and on the steps`() {
        val c = shares(lot("l1", "20000.00", "12000.00"))
        c.incomes.single().refs shouldBe listOf("item:l1")
        c.steps.map { it.id } shouldContain "transfer.securities"
        c.steps.filter { it.id.startsWith("transfer.") }.all { it.article != null && it.refs.isNotEmpty() } shouldBe true
    }
}
