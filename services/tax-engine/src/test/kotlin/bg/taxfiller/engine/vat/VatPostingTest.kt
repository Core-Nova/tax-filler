package bg.taxfiller.engine.vat

import bg.taxfiller.engine.model.VatCredit
import bg.taxfiller.engine.model.VatDocumentKind
import bg.taxfiller.engine.model.VatLedgerName
import bg.taxfiller.engine.model.VatPartner
import bg.taxfiller.engine.model.VatPosting
import bg.taxfiller.engine.model.VatPostingLine
import bg.taxfiller.engine.model.VatPostingRequest
import bg.taxfiller.engine.model.VatProposal
import bg.taxfiller.engine.model.VatSide
import bg.taxfiller.engine.model.VatSupply
import bg.taxfiller.engine.rules.vat.VatPostingProposer
import io.kotest.matchers.collections.shouldBeEmpty
import io.kotest.matchers.collections.shouldContain
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.DynamicTest
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.TestFactory
import java.time.LocalDate

/** TX10: from one document to its ledger rows (skill vat-and-ledgers, table 2.7), and where a person must decide. */
class VatPostingTest {
    private val proposer = VatPostingProposer(VatFixtures.pack, VatFixtures.identifiers)
    private val home = VatPartner(country = "BG", vatNumber = VatFixtures.CUSTOMER, name = "Клиент Пример ЕООД")
    private val eu = VatPartner(country = "DE", vatNumber = "DE000000001", name = "Beispiel GmbH")
    private val abroad = VatPartner(country = "US", identifier = "X1", name = "Example Inc")

    private fun line(
        base: String,
        vat: String? = null,
        rate: String? = null,
        reason: String? = null,
    ) = VatPostingLine(rate, base.toBigDecimal(), vat?.toBigDecimal(), reason)

    private fun document(
        side: VatSide,
        partner: VatPartner,
        vararg lines: VatPostingLine,
    ) = VatPostingRequest(
        kind = VatDocumentKind.INVOICE,
        side = side,
        documentNumber = "0000000777",
        documentDate = LocalDate.of(2026, 3, 20),
        partner = partner,
        subject = "Стоки",
        credit = VatCredit.FULL.takeIf { side == VatSide.BUYER },
        lines = lines.toList(),
    )

    private fun sold(
        partner: VatPartner,
        vararg lines: VatPostingLine,
    ) = document(VatSide.SELLER, partner, *lines)

    private fun bought(
        partner: VatPartner,
        vararg lines: VatPostingLine,
    ) = document(VatSide.BUYER, partner, *lines)

    private fun VatPosting.filled(): Map<String, String> =
        row.amounts
            .filterKeys { it !in setOf("9", "10") || ledger == VatLedgerName.PURCHASES }
            .mapValues { it.value.toPlainString() }

    private fun VatProposal.persons() = personReasons.map { it.key }

    private fun VatProposal.short() = postings.map { Triple(it.ledger.name, it.row.documentType, it.filled()) }

    private class Expected(
        val title: String,
        val request: VatPostingRequest,
        val rows: List<Triple<String, String, Map<String, String>>>,
        val persons: List<String> = emptyList(),
    )

    private fun one(
        ledger: String,
        type: String,
        vararg amounts: Pair<String, String>,
    ) = listOf(Triple(ledger, type, amounts.toMap()))

    private fun sales(): List<Expected> =
        listOf(
            Expected(
                "20 and 9 percent on one invoice",
                sold(home, line("100.00", "20.00", "20"), line("50.00", "4.50", "9")),
                one(
                    "SALES",
                    "01",
                    "11" to "100.00",
                    "12" to "20.00",
                    "17" to "50.00",
                    "18" to "4.50",
                ),
            ),
            Expected("tax without a stated rate", sold(home, line("50.00", "4.50")), one("SALES", "01", "17" to "50.00", "18" to "4.50")),
            Expected(
                "credit note",
                sold(home, line("100.00", "20.00", "20")).copy(kind = VatDocumentKind.CREDIT_NOTE),
                one(
                    "SALES",
                    "03",
                    "11" to "-100.00",
                    "12" to "-20.00",
                ),
            ),
            Expected("export", sold(abroad, line("100.00", reason = "export")), one("SALES", "01", "19" to "100.00")),
            Expected(
                "export to a partner here",
                sold(home, line("100.00", reason = "export")),
                one("SALES", "01", "19" to "100.00"),
                listOf("partner_place"),
            ),
            Expected("goods to the EU", sold(eu, line("100.00", reason = "intra_community_supply")), one("SALES", "01", "20" to "100.00")),
            Expected(
                "goods to the EU, no reason given",
                sold(eu, line("100.00")).copy(supply = VatSupply.GOODS),
                one(
                    "SALES",
                    "01",
                    "20" to "100.00",
                ),
                listOf("no_vat_reason_missing"),
            ),
            Expected(
                "service to the EU",
                sold(eu, line("100.00", reason = "service_other_member_state")),
                one(
                    "SALES",
                    "01",
                    "22" to "100.00",
                ),
            ),
            Expected("triangular", sold(eu, line("100.00", reason = "triangular")), one("SALES", "01", "25" to "100.00")),
            Expected("exempt", sold(home, line("100.00", reason = "exempt")), one("SALES", "01", "24" to "100.00")),
            Expected(
                "report of sales",
                sold(VatPartner(country = "BG"), line("100.00", "20.00", "20")).copy(kind = VatDocumentKind.SALES_REPORT),
                one(
                    "SALES",
                    "81",
                    "11" to "100.00",
                    "12" to "20.00",
                ),
            ),
            Expected("no tax and no reason", sold(home, line("100.00")), emptyList(), listOf("no_rule")),
            Expected(
                "a wrong tax",
                sold(home, line("100.00", "25.00", "20")),
                one("SALES", "01", "11" to "100.00", "12" to "25.00"),
                listOf("vat_mismatch"),
            ),
            Expected(
                "a rate the year does not have",
                sold(home, line("100.00", "7.00", "7")),
                emptyList(),
                listOf("no_rule", "rate_unknown"),
            ),
            Expected(
                "unknown country",
                sold(VatPartner(name = "X"), line("100.00")),
                emptyList(),
                listOf("partner_country_missing", "partner_id_missing"),
            ),
        )

    private fun purchases(): List<Expected> =
        listOf(
            Expected("full credit", bought(home, line("100.00", "20.00", "20")), one("PURCHASES", "01", "10" to "100.00", "11" to "20.00")),
            Expected(
                "partial credit",
                bought(home, line("100.00", "20.00", "20")).copy(credit = VatCredit.PARTIAL),
                one(
                    "PURCHASES",
                    "01",
                    "12" to "100.00",
                    "13" to "20.00",
                ),
            ),
            Expected(
                "no credit",
                bought(home, line("100.00", "20.00", "20")).copy(credit = VatCredit.NONE),
                one(
                    "PURCHASES",
                    "01",
                    "9" to "120.00",
                ),
            ),
            Expected(
                "credit not decided",
                bought(home, line("100.00", "20.00", "20")).copy(credit = null),
                one(
                    "PURCHASES",
                    "01",
                    "10" to "100.00",
                    "11" to "20.00",
                ),
                listOf("credit_decision"),
            ),
            Expected(
                "an expense without credit",
                bought(home, line("100.00", "20.00", "20")).copy(credit = null, expenseKind = "car_costs"),
                one(
                    "PURCHASES",
                    "01",
                    "9" to "120.00",
                ),
                listOf("credit_exception"),
            ),
            Expected(
                "a supplier without registration",
                bought(home, line("100.00", reason = "supplier_not_registered")),
                one(
                    "PURCHASES",
                    "01",
                    "9" to "100.00",
                ),
            ),
            Expected(
                "import",
                bought(abroad, line("100.00", "20.00", "20")).copy(kind = VatDocumentKind.CUSTOMS_DECLARATION),
                one(
                    "PURCHASES",
                    "07",
                    "10" to "100.00",
                    "11" to "20.00",
                ),
                listOf("customs_vat_paid"),
            ),
            Expected(
                "goods from outside the EU with the invoice",
                bought(abroad, line("100.00")).copy(supply = VatSupply.GOODS),
                emptyList(),
                listOf("customs_document_needed"),
            ),
            Expected("foreign tax", bought(eu, line("100.00", "19.00", "19")), emptyList(), listOf("foreign_vat", "rate_unknown")),
            Expected("goods or service not said", bought(eu, line("100.00")), emptyList(), listOf("supply_missing")),
            Expected(
                "middle party of a triangular operation",
                bought(eu, line("100.00", reason = "triangular")),
                one(
                    "PURCHASES",
                    "01",
                    "15" to "100.00",
                ),
            ),
        )

    @TestFactory
    fun `a document gives its rows and says when a person decides`(): List<DynamicTest> =
        (sales() + purchases()).map { case ->
            DynamicTest.dynamicTest(case.title) {
                val proposal = proposer.propose(case.request)
                proposal.short() shouldBe case.rows
                proposal.persons() shouldBe case.persons
                proposal.protocolRequired shouldBe false
                proposal.postings.forEach { it.period shouldBe "2026-03" }
            }
        }

    @Test
    fun `goods from the EU give our protocol in both ledgers, in the month of the 15th day after the supply`() {
        val invoice =
            bought(
                eu,
                line("1000.00"),
            ).copy(supply = VatSupply.GOODS, documentDate = LocalDate.of(2026, 5, 2), taxEventDate = LocalDate.of(2026, 3, 28))
        val open = proposer.propose(invoice)
        open.protocolRequired shouldBe true
        open.persons() shouldBe listOf("protocol_needed")
        open.short() shouldBe
            listOf(
                Triple("SALES", "09", mapOf("13" to "1000.00", "15" to "200.00")),
                Triple("PURCHASES", "09", mapOf("10" to "1000.00", "11" to "200.00")),
            )
        open.postings.map { it.period } shouldBe listOf("2026-04", "2026-04")
        open.postings.map { it.row.documentNumber } shouldBe listOf("", "")

        val done = proposer.propose(invoice.copy(protocolNumber = "0000000009", protocolDate = LocalDate.of(2026, 4, 15)))
        done.persons().shouldBeEmpty()
        done.postings.map { it.row.documentNumber to it.row.documentDate }.distinct() shouldBe
            listOf("0000000009" to LocalDate.of(2026, 4, 15))
    }

    @Test
    fun `an invoice for an advance does not bring the month forward`() {
        // ЗДДС чл. 51, ал. 4 and 5: invoice for an advance on 10 January, the goods leave on 20 March
        val advance =
            sold(eu, line("1000.00", reason = "intra_community_supply"))
                .copy(documentDate = LocalDate.of(2026, 1, 10), taxEventDate = LocalDate.of(2026, 3, 20))
        val proposal = proposer.propose(advance)
        proposal.postings.single().period shouldBe "2026-04"
        proposal.persons() shouldBe listOf("advance_invoice")
        // an invoice after the supply and before the 15th still decides
        val later = proposer.propose(advance.copy(documentDate = LocalDate.of(2026, 3, 25)))
        later.postings.single().period shouldBe "2026-03"
        later.persons().shouldBeEmpty()
        val bought =
            bought(eu, line("1000.00"))
                .copy(supply = VatSupply.GOODS, documentDate = LocalDate.of(2026, 1, 10), taxEventDate = LocalDate.of(2026, 3, 20))
        proposer.propose(bought).postings.map { it.period } shouldBe listOf("2026-04", "2026-04")
    }

    @Test
    fun `a service from abroad without a right to credit is charged and booked in column 9`() {
        val service =
            bought(abroad, line("300.00"))
                .copy(
                    supply = VatSupply.SERVICES,
                    credit = VatCredit.NONE,
                    protocolNumber = "0000000010",
                    protocolDate = LocalDate.of(2026, 3, 25),
                )
        proposer.propose(service).short() shouldBe
            listOf(Triple("SALES", "09", mapOf("14" to "300.00", "15" to "60.00")), Triple("PURCHASES", "09", mapOf("9" to "360.00")))
    }

    private fun waste(reason: String? = "reverse_charge") =
        bought(home, line("1000.00", reason = reason))
            .copy(operationKind = "01", protocolNumber = "0000000011", protocolDate = LocalDate.of(2026, 4, 2))

    @Test
    fun `waste and grain give the buyer the protocol in both ledgers and the supplier's invoice without amounts`() {
        // ППЗДДС чл. 97а, ал. 1 and 5
        val proposal = proposer.propose(waste())
        proposal.short() shouldBe
            listOf(
                Triple("SALES", "09", mapOf("14" to "1000.00", "15" to "200.00")),
                Triple("PURCHASES", "09", mapOf("10" to "1000.00", "11" to "200.00")),
                Triple("PURCHASES", "01", emptyMap()),
            )
        proposal.postings.map { it.row.operationKind } shouldBe listOf("01", "01", "01")
        proposal.postings.map { it.row.documentNumber to it.period } shouldBe
            listOf("0000000011" to "2026-04", "0000000011" to "2026-04", "0000000777" to "2026-03")
        proposal.postings.last().verify shouldBe true
        proposal.persons().shouldBeEmpty()
        val credit = proposer.propose(waste().copy(kind = VatDocumentKind.CREDIT_NOTE))
        credit.short().map { it.second } shouldBe listOf("09", "09", "03")
    }

    @Test
    fun `our own protocol for waste leaves the supplier's invoice to a person`() {
        val proposal = proposer.propose(waste().copy(kind = VatDocumentKind.PROTOCOL))
        proposal.short().map { it.first to it.second } shouldBe listOf("SALES" to "09", "PURCHASES" to "09")
        proposal.persons() shouldBe listOf("received_invoice_row")
    }

    @Test
    fun `an invoice with waste and a taxed line stays one row of the purchase ledger`() {
        val mixed = waste().copy(lines = listOf(line("1000.00", reason = "reverse_charge"), line("50.00", "10.00", "20")))
        val invoice = proposer.propose(mixed).postings.single { it.row.documentType == "01" }
        invoice.filled() shouldBe mapOf("10" to "50.00", "11" to "10.00")
        invoice.row.operationKind shouldBe "01"
    }

    @Test
    fun `the seller of waste or grain enters the base in 9 and 11 with the code and no tax`() {
        // ППЗДДС чл. 97а, ал. 1 and 3
        listOf("01" to "reverse_charge", "02" to null).forEach { (kind, reason) ->
            val proposal = proposer.propose(sold(home, line("1000.00", reason = reason)).copy(operationKind = kind))
            val row = proposal.postings.single().row
            row.operationKind shouldBe kind
            row.amounts.mapValues { it.value.toPlainString() } shouldBe mapOf("9" to "1000.00", "10" to "0.00", "11" to "1000.00")
            proposal.persons().shouldBeEmpty()
            VatFixtures.codes(VatFixtures.month(sales = listOf(row.copy(number = 1)))).shouldBeEmpty()
        }
    }

    @Test
    fun `a reverse charge without its code or its buyer's number is left to a person`() {
        val sale = sold(home, line("1000.00", reason = "reverse_charge"))
        val unregistered = home.copy(vatNumber = null, identifier = "000000018")
        listOf(
            sale to "operation_kind_missing",
            waste().copy(operationKind = null) to "operation_kind_missing",
            sale.copy(operationKind = "01", partner = unregistered) to "buyer_vat_number_missing",
        ).forEach { (request, person) ->
            val proposal = proposer.propose(request)
            proposal.postings.shouldBeEmpty()
            proposal.persons() shouldBe listOf(person)
        }
    }

    @Test
    fun `what is proposed for a document passes the check of its month`() {
        val requests =
            listOf(
                sold(home, line("100.00", "20.00", "20")),
                sold(eu, line("100.00", reason = "service_other_member_state")).copy(documentNumber = "0000000778"),
            )
        val rows = requests.flatMap { proposer.propose(it).postings }.mapIndexed { i, p -> p.row.copy(number = i + 1) }
        VatFixtures.codes(VatFixtures.month(rows)).shouldBeEmpty()
    }

    @Test
    fun `every proposal names its rules, reasons and articles, and that they are not confirmed`() {
        val posting = proposer.propose(sold(home, line("100.00", "20.00", "20"), line("10.00", reason = "exempt"))).postings.single()
        posting.rules shouldBe listOf("sale_standard_rate", "exempt_supply")
        posting.reasons.size shouldBe 2
        posting.legalRefs shouldContain "ЗДДС чл. 66"
        posting.verify shouldBe true
    }
}
