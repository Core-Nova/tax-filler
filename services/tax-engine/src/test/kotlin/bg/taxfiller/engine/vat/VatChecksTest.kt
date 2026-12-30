package bg.taxfiller.engine.vat

import bg.taxfiller.engine.model.VatBranch
import bg.taxfiller.engine.model.VatEarlierDocument
import bg.taxfiller.engine.model.VatLedgerName
import bg.taxfiller.engine.model.VatLedgerRow
import bg.taxfiller.engine.model.VatOpenCredit
import bg.taxfiller.engine.model.VatReturnInput
import bg.taxfiller.engine.model.VatReturnOptions
import bg.taxfiller.engine.model.VatSeverity
import bg.taxfiller.engine.model.VatViesRow
import bg.taxfiller.engine.vat.VatFixtures.amounts
import bg.taxfiller.engine.vat.VatFixtures.codes
import bg.taxfiller.engine.vat.VatFixtures.month
import bg.taxfiller.engine.vat.VatFixtures.purchase
import bg.taxfiller.engine.vat.VatFixtures.sale
import io.kotest.assertions.withClue
import io.kotest.matchers.collections.shouldBeEmpty
import io.kotest.matchers.shouldBe
import io.kotest.matchers.string.shouldNotContain
import org.junit.jupiter.api.DynamicTest
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.TestFactory
import java.time.LocalDate

/** TX10: every rule of `vat-findings.yaml` that a month can break, one month per rule, and that it is the only one it breaks. */
class VatChecksTest {
    private val clean = month(listOf(sale()), listOf(purchase()))

    private fun sales(vararg rows: VatLedgerRow) = month(sales = rows.toList())

    private fun purchases(vararg rows: VatLedgerRow) = month(purchases = rows.toList())

    private fun protocol(row: VatLedgerRow) = row.copy(documentType = "09", documentNumber = "0000000009", partnerId = "DE000000001")

    private fun options(vararg entered: Pair<String, String>) =
        VatReturnOptions(openCredits = listOf(VatOpenCredit("2026-02", "5.00".toBigDecimal())), enteredCells = amounts(*entered))

    private fun credits(vararg credits: Pair<String, String>) =
        VatReturnOptions(openCredits = credits.map { VatOpenCredit(it.first, it.second.toBigDecimal()) })

    private fun broken(): List<Pair<String, VatReturnInput>> =
        listOf(
            "period.valid" to clean.copy(asOf = LocalDate.of(2026, 2, 28)),
            "period.valid" to clean.copy(period = "2028-07", asOf = null, sales = emptyList(), purchases = emptyList()),
            "period.valid" to clean.run { copy(registrant = registrant.copy(registeredFrom = LocalDate.of(2026, 4, 1))) },
            "period.valid" to clean.run { copy(registrant = registrant.copy(registeredTo = LocalDate.of(2026, 2, 28))) },
            "period.already_filed" to clean.copy(options = VatReturnOptions(alreadyFiled = true)),
            "row.serial" to sales(sale(1), sale(2).copy(number = 3)),
            "row.branch_order" to sales(sale(1).copy(branch = 2), sale(2).copy(branch = 1)),
            "row.branch_unknown" to
                sales(sale().copy(branch = 7)).run { copy(registrant = registrant.copy(branches = listOf(VatBranch(1)))) },
            "row.type_ledger" to purchases(purchase().copy(documentType = "81")),
            "row.type_ledger" to sales(sale().copy(documentType = "99")),
            "row.operation_kind" to sales(sale().copy(operationKind = "77")),
            "row.amount_column" to sales(sale(1, "11" to "100.00", "12" to "20.00", "44" to "1.00")),
            "row.same_sign" to
                purchases(purchase(1, "10" to "100.00", "11" to "20.00", "9" to "-5.00")).copy(options = options("80" to "0.00")),
            "row.cash_scheme" to sales(sale().copy(documentType = "11")),
            "row.sales_sums" to sales(sale(1, "9" to "90.00", "11" to "100.00", "12" to "20.00")),
            "row.name_with_id" to sales(sale().copy(partnerName = null)),
            "return.coefficient" to purchases(purchase(1, "12" to "100.00", "13" to "20.00")).copy(options = options("80" to "0.00")),
            "return.coefficient" to clean.run { copy(registrant = registrant.copy(coefficient = "1.20".toBigDecimal())) },
            "return.totals" to clean.copy(options = options("70" to "6.00", "71" to "4.00")),
            "return.totals" to clean.copy(options = options("70" to "5.00", "71" to "4.00")),
            "return.totals" to clean.copy(options = options("50" to "10.00")),
            "return.totals" to purchases(purchase()).copy(options = options("80" to "15.01")),
            "vies.required" to sales(sale(1, "20" to "100.00").copy(partnerId = "DE000000001")).copy(vies = emptyList()),
            "vies.partner_prefix" to sales(sale(1, "20" to "100.00")),
            "row.vat_rate" to sales(sale(1, "11" to "100.00", "12" to "19.50")),
            "row.vat_rate" to purchases(purchase(1, "10" to "100.00", "11" to "21.00")).copy(options = options("80" to "0.00")),
            "row.counterparty_id" to sales(sale().copy(partnerId = "BG000000019")),
            "row.invoice_number" to sales(sale().copy(documentNumber = "17")),
            "row.invoice_number" to sales(sale(1), sale(2).copy(documentNumber = "0000000103")),
            "row.invoice_number" to sales(sale(1), sale(2).copy(documentNumber = "0000000101")),
            "row.duplicate" to
                clean.copy(
                    earlierDocuments = listOf(VatEarlierDocument(VatLedgerName.PURCHASES, "01", "0000000901", VatFixtures.SUPPLIER)),
                ),
            "row.credit_period" to clean.copy(purchases = listOf(purchase().copy(documentDate = LocalDate.of(2025, 2, 28)))),
            "row.credit_period" to clean.copy(purchases = listOf(purchase().copy(documentDate = LocalDate.of(2026, 4, 1)))),
            "row.credit_note_sign" to clean.copy(sales = listOf(sale(), sale(2).copy(documentType = "03"))),
            "row.no_credit" to clean.copy(purchases = listOf(purchase().copy(expenseKind = "car"))),
            "reverse.both_ledgers" to sales(protocol(sale(1, "13" to "100.00", "15" to "20.00"))),
            "reverse.missing" to purchases(purchase(1, "9" to "100.00").copy(partnerId = "DE000000001")),
            "doc.issue_time" to sales(sale().copy(taxEventDate = LocalDate.of(2026, 3, 4))),
            "refund.cells" to purchases(purchase()),
            "refund.credit_month" to clean.copy(options = VatReturnOptions(carriedCredit = "5.00".toBigDecimal())),
            "refund.credit_expired" to clean.copy(options = credits("2025-12" to "5.00")),
            "refund.last_month" to clean.copy(options = credits("2026-01" to "50.00")),
        )

    @Test
    fun `a clean month has no findings`() {
        codes(clean).shouldBeEmpty()
    }

    @TestFactory
    fun `a broken rule is the only finding`(): List<DynamicTest> =
        broken().mapIndexed {
                i,
                (code, input),
            ->
            DynamicTest.dynamicTest("${i + 1} $code") { codes(input).distinct() shouldBe listOf(code) }
        }

    @Test
    fun `the VIES sums are compared with the return`() {
        val input =
            sales(sale(1, "20" to "100.00").copy(partnerId = "DE000000001"))
                .copy(vies = listOf(VatViesRow(1, "DE000000001", "90.00".toBigDecimal(), "0.00".toBigDecimal(), "0.00".toBigDecimal())))
        VatFixtures.compute(input).findings.map { it.code to it.cell } shouldBe listOf("vies.totals" to "15")
    }

    @Test
    fun `the partial credit is recalculated in December and in the last month of a registration`() {
        val december =
            clean
                .copy(
                    period = "2026-12",
                    asOf = null,
                    sales = listOf(sale().copy(documentDate = LocalDate.of(2026, 12, 10))),
                    purchases = listOf(purchase().copy(documentDate = LocalDate.of(2026, 12, 10))),
                ).run { copy(registrant = registrant.copy(coefficient = "0.60".toBigDecimal())) }
        VatFixtures.compute(december).findings.map { "${it.code} ${it.cell}" } shouldBe listOf("return.annual_adjustment 43")
        codes(december.run { copy(registrant = registrant.copy(coefficient = null)) }).shouldBeEmpty()
        val adjusted =
            december.purchases + purchase(2, "14" to "-2.00").copy(documentType = "09", documentDate = LocalDate.of(2026, 12, 31))
        codes(december.copy(purchases = adjusted)).filter { it.startsWith("return.") }.shouldBeEmpty()
        val march = clean.run { copy(registrant = registrant.copy(coefficient = "0.60".toBigDecimal())) }
        codes(march).shouldBeEmpty()
        codes(march.run { copy(registrant = registrant.copy(registeredTo = LocalDate.of(2026, 3, 20))) }) shouldBe
            listOf("return.annual_adjustment")
    }

    @Test
    fun `cell 82 ends with 2026`() {
        val input = purchases(purchase()).copy(options = VatReturnOptions(enteredCells = amounts("82" to "10.00")))
        codes(input).shouldBeEmpty()
        val later =
            input.copy(
                period = "2027-01",
                asOf = null,
                purchases = listOf(purchase().copy(documentDate = LocalDate.of(2027, 1, 5))),
            )
        VatFixtures.compute(later).findings.map { it.code to it.cell } shouldBe listOf("refund.cells" to "82")
    }

    @Test
    fun `a reduced registration does not fill the columns of the full one`() {
        val input = sales(sale()).run { copy(registrant = registrant.copy(registrationKind = "services_eu")) }
        VatFixtures.compute(input).findings.map { it.code to it.column } shouldBe
            listOf("11", "12").map { "row.registration_columns" to it }
    }

    @Test
    fun `call-off stock needs its columns and its own code`() {
        val row = sale(1, "9" to "10.00").copy(documentType = "04", operationKind = null, subject = null, partnerId = "DE000000001")
        VatFixtures
            .compute(sales(row))
            .findings
            .filter { it.code == "row.call_off" }
            .map { it.column } shouldBe listOf("8", "8а")
    }

    @Test
    fun `a cancelling row is neither a duplicate nor a break in the numbers`() {
        val cancel = sale(2, "11" to "-100.00", "12" to "-20.00").copy(documentNumber = "0000000101")
        codes(sales(sale(1), cancel)).shouldBeEmpty()
    }

    @Test
    fun `an unknown person without a number and a member state's number pass`() {
        codes(sales(sale().copy(partnerId = "999999999999999"))).shouldBeEmpty()
        codes(sales(sale(1, "23" to "100.00").copy(partnerId = "DE000000001"))).shouldBeEmpty()
    }

    @Test
    fun `a finding says where but never what`() {
        val all = broken().flatMap { (_, input) -> VatFixtures.compute(input).findings }
        all.forEach { finding ->
            withClue(finding.code) {
                listOf(VatFixtures.CUSTOMER, "Клиент", "100.00").forEach { finding.toString() shouldNotContain it }
            }
        }
    }

    @Test
    fun `only blocking findings block`() {
        VatFixtures.compute(purchases(purchase())).blocked shouldBe false
        val blocked = VatFixtures.compute(sales(sale().copy(partnerName = null)))
        blocked.blocked shouldBe true
        blocked.findings.single().severity shouldBe VatSeverity.BLOCKS_FILING
        blocked.findings.single().rowRef shouldBe "sale-1"
    }
}
