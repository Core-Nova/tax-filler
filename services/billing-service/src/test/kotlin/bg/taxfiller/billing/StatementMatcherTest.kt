package bg.taxfiller.billing

import bg.taxfiller.billing.model.PayableInvoice
import bg.taxfiller.billing.model.StatementLine
import bg.taxfiller.billing.model.StatementMatcher
import bg.taxfiller.billing.model.StatementMatching
import io.kotest.matchers.collections.shouldBeEmpty
import io.kotest.matchers.collections.shouldContainExactly
import io.kotest.matchers.collections.shouldContainExactlyInAnyOrder
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import java.math.BigDecimal
import java.time.LocalDate
import java.util.UUID

/** AF41c: the matcher on its own. Made-up numbers, names and references only. */
class StatementMatcherTest {
    private val day = LocalDate.of(2026, 11, 20)

    private fun line(
        amount: String,
        reference: String? = null,
        counterparty: String? = null,
        currency: String = "EUR",
        entry: Int = 1,
    ) = StatementLine(1, entry, BigDecimal(amount), currency, day, reference, counterparty)

    private fun invoice(
        number: String,
        open: String,
        currency: String = "EUR",
        clientId: UUID = UUID.randomUUID(),
    ) = PayableInvoice(UUID.randomUUID(), clientId, null, number, BigDecimal(open), currency)

    private fun propose(
        lines: List<StatementLine>,
        invoices: List<PayableInvoice>,
        names: Map<UUID, List<String>> = emptyMap(),
    ) = StatementMatcher.propose(lines, invoices) { names[it.clientId].orEmpty() }

    @Test
    fun `an exact amount with the invoice number in the reference is proposed`() {
        val wanted = invoice("0000000123", "120.00")
        val other = invoice("0000000124", "120.00")
        val proposals = propose(listOf(line("120.0", reference = "Invoice 0000000123")), listOf(wanted, other))
        proposals.size shouldBe 1
        proposals[0].basis shouldBe StatementMatching.BY_NUMBER
        proposals[0].ambiguous shouldBe false
        proposals[0].candidates.map { it.id } shouldContainExactly listOf(wanted.id)
    }

    @Test
    fun `the number without its leading zeros counts when it keeps enough digits`() {
        StatementMatcher.numberIn("0000000123", "INV-123 November") shouldBe true
        StatementMatcher.numberIn("0000000042", "INV 42") shouldBe false
        StatementMatcher.numberIn("0000000042", "INV 0000000042") shouldBe true
        StatementMatcher.numberIn("0000000123", "ref 11234") shouldBe false
    }

    @Test
    fun `a client name in the counterparty is proposed when no number matches`() {
        val client = UUID.randomUUID()
        val wanted = invoice("0000000300", "75.50", clientId = client)
        val names = mapOf(client to listOf("Sample Trading Ltd."))
        val proposals = propose(listOf(line("75.50", counterparty = "SAMPLE TRADING LTD")), listOf(wanted), names)
        proposals.single().basis shouldBe StatementMatching.BY_CLIENT_NAME
        proposals
            .single()
            .candidates
            .single()
            .id shouldBe wanted.id
    }

    @Test
    fun `a name matches as whole words only`() {
        StatementMatcher.nameIn("Example Books", "payment from EXAMPLE-BOOKS, thanks") shouldBe true
        StatementMatcher.nameIn("Example Books", "payment from Examples Bookshop") shouldBe false
        StatementMatcher.nameIn("AB", "AB transfer") shouldBe false
    }

    @Test
    fun `a number match wins over a name match`() {
        val client = UUID.randomUUID()
        val byName = invoice("0000000500", "40.00", clientId = client)
        val byNumber = invoice("0000000501", "40.00")
        val names = mapOf(client to listOf("Sample Studio"))
        val proposals = propose(listOf(line("40.00", "Sample Studio 0000000501")), listOf(byName, byNumber), names)
        proposals.single().basis shouldBe StatementMatching.BY_NUMBER
        proposals.single().candidates.map { it.id } shouldContainExactly listOf(byNumber.id)
    }

    @Test
    fun `two invoices with the same evidence are ambiguous and none is picked`() {
        val client = UUID.randomUUID()
        val first = invoice("0000000600", "90.00", clientId = client)
        val second = invoice("0000000601", "90.00", clientId = client)
        val names = mapOf(client to listOf("Example Partners"))
        val proposal = propose(listOf(line("90.00", counterparty = "Example Partners")), listOf(first, second), names).single()
        proposal.ambiguous shouldBe true
        proposal.candidates.map { it.id } shouldContainExactlyInAnyOrder listOf(first.id, second.id)
    }

    @Test
    fun `another currency is never matched, and nothing is converted`() {
        val bgn = invoice("0000000700", "100.00", currency = "BGN")
        propose(listOf(line("100.00", "0000000700", currency = "EUR")), listOf(bgn)).shouldBeEmpty()
        propose(listOf(line("100.00", "0000000700", currency = "BGN")), listOf(bgn)).size shouldBe 1
    }

    @Test
    fun `another amount, a debit line and a line without evidence give nothing`() {
        val open = invoice("0000000800", "55.00")
        propose(listOf(line("55.01", "0000000800")), listOf(open)).shouldBeEmpty()
        propose(listOf(line("-55.00", "0000000800")), listOf(open)).shouldBeEmpty()
        propose(listOf(line("55.00", "monthly fee")), listOf(open)).shouldBeEmpty()
        propose(listOf(line("55.00")), listOf(open)).shouldBeEmpty()
    }

    @Test
    fun `only invoices of a credit line's amount and currency are named as worth a name read`() {
        val same = invoice("0000000900", "10.00")
        val other = invoice("0000000901", "11.00")
        val lines = listOf(line("10.00", entry = 1), line("-11.00", entry = 2))
        StatementMatcher.amountCandidates(lines, listOf(same, other)).map { it.id } shouldContainExactly listOf(same.id)
    }
}
