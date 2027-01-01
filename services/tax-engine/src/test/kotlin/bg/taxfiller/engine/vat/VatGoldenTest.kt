package bg.taxfiller.engine.vat

import bg.taxfiller.engine.model.VatCallOffRow
import bg.taxfiller.engine.model.VatComputed
import bg.taxfiller.engine.model.VatLedgerRow
import bg.taxfiller.engine.model.VatReturnInput
import bg.taxfiller.engine.rules.vat.VatFileContent
import com.fasterxml.jackson.databind.JsonNode
import com.fasterxml.jackson.databind.ObjectMapper
import com.fasterxml.jackson.databind.node.ObjectNode
import com.fasterxml.jackson.dataformat.yaml.YAMLFactory
import io.kotest.assertions.withClue
import io.kotest.matchers.collections.shouldNotBeEmpty
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.DynamicTest
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.TestFactory
import org.springframework.core.io.support.PathMatchingResourcePatternResolver
import java.time.LocalDate

/**
 * TX10: whole months with hand-computed cells (`src/test/resources/golden-vat`), each also written to its files and read back.
 * The registrant is [VatFixtures.registrant] plus what a case changes.
 */
class VatGoldenTest {
    private val yaml = ObjectMapper(YAMLFactory()).findAndRegisterModules()

    private class Case(
        val name: String,
        val input: VatReturnInput,
        val expected: JsonNode,
    )

    private fun cases(): List<Case> =
        PathMatchingResourcePatternResolver().getResources("classpath:golden-vat/BG/*/*.yaml").map { file ->
            val tree = file.inputStream.use { yaml.readTree(it) }
            val input = tree.path("input") as ObjectNode
            val registrant = yaml.valueToTree<ObjectNode>(VatFixtures.registrant)
            input.path("registrant").properties().forEach { (k, v) -> registrant.set<JsonNode>(k, v) }
            input.set<JsonNode>("registrant", registrant)
            Case(file.filename!!.removeSuffix(".yaml"), yaml.treeToValue(input, VatReturnInput::class.java), tree.path("expected"))
        }

    @Test
    fun `there are golden months`() {
        cases().shouldNotBeEmpty()
    }

    @TestFactory
    fun `a golden month gives its cells, result, VIES lines and findings`(): List<DynamicTest> =
        cases().map { case -> DynamicTest.dynamicTest(case.name) { check(case) } }

    private fun check(case: Case) {
        val computed = VatFixtures.compute(case.input)
        val expected = case.expected
        val cells = expected.path("cells")
        computed.cells.associate { it.cell to it.amount.toPlainString() } shouldBe
            VatFixtures.pack.returnDef.cells
                .associate { it.cell to (cells.path(it.cell).textValue() ?: "0.00") }
        val result = expected.path("result")
        computed.result.outcome.name shouldBe result.path("outcome").textValue()
        computed.result.payable.toPlainString() shouldBe result.path("payable").textValue()
        computed.result.refundRequested.toPlainString() shouldBe result.path("refundRequested").textValue()
        computed.result.carriedAfter.toPlainString() shouldBe result.path("carriedAfter").textValue()
        computed.findings.map { "${it.code} ${it.ledger} ${it.row}" } shouldBe expected.path("findings").map { it.textValue() }
        computed.vies.rows.map { listOf(it.partnerVatNumber, "${it.goods}", "${it.triangular}", "${it.services}") } shouldBe
            expected.path("vies").map { line -> line.map { it.textValue() } }
    }

    @TestFactory
    fun `the files of a golden month have exact records and read back as the same month`(): List<DynamicTest> =
        cases().map { case -> DynamicTest.dynamicTest(case.name) { roundTrip(case) } }

    private fun roundTrip(case: Case) {
        val computed = VatFixtures.compute(case.input)
        val files = VatFixtures.files(case.input)
        files.mapValues { VatFixtures.lines(it.value).size } shouldBe
            case.expected
                .path("records")
                .properties()
                .asSequence()
                .associate { it.key to it.value.intValue() }
        files.forEach { (name, bytes) -> checkRecords(name, bytes) }

        val read = VatFixtures.read(files)
        read.period shouldBe case.input.period
        read.vatNumber shouldBe case.input.registrant.vatNumber
        read.declaredCells shouldBe computed.cells.associate { it.cell to it.amount }
        read.sales.map(::written) shouldBe computed.sales.map(::written)
        read.purchases.map(::written) shouldBe computed.purchases.map(::written)
        read.vies shouldBe computed.vies.rows
        withClue(read.findings.map { it.code }) { read.findings.none { it.severity.name == "BLOCKS_FILING" } shouldBe true }
        recomputed(case, computed, read.sales, read.purchases)
    }

    /** What was read gives the same files again, byte for byte. */
    private fun recomputed(
        case: Case,
        computed: VatComputed,
        sales: List<VatLedgerRow>,
        purchases: List<VatLedgerRow>,
    ) {
        val again = case.input.copy(sales = sales, purchases = purchases)
        VatFixtures.compute(again).cells shouldBe computed.cells
        VatFixtures.files(again).mapValues { it.value.toList() } shouldBe VatFixtures.files(case.input).mapValues { it.value.toList() }
    }

    private fun checkRecords(
        name: String,
        bytes: ByteArray,
    ) {
        val file =
            VatFixtures.pack.files.files
                .first { it.name == name }
        val lines = VatFixtures.lines(bytes)
        withClue(name) {
            lines.forEach { line ->
                val record = file.records.singleOrNull() ?: file.records.first { line.startsWith(it.record) }
                line.length shouldBe record.length
            }
            // one byte per character, two for CR LF
            bytes.size shouldBe lines.sumOf { it.length + 2 }
        }
    }

    /** A row without what the files do not hold: the caller's id, the facts of checks, and zero amounts. */
    private fun written(row: VatLedgerRow): VatLedgerRow =
        row.copy(
            ref = null,
            taxEventDate = null,
            expenseKind = null,
            amounts = row.amounts.filterValues { it.signum() != 0 },
        )

    @Test
    fun `call-off stock is written as section four of VIES and read back`() {
        val row =
            VatFixtures.sale(1, "9" to "750.00").copy(
                documentType = "04",
                partnerId = "DE000000001",
                partnerName = "Beispiel GmbH",
                documentDate = LocalDate.of(2026, 3, 9),
                operationKind =
                    VatFixtures.pack.main.operationKinds
                        .first { it.callOff && !it.noSubjectText }
                        .code,
            )
        val input = VatFixtures.month(listOf(row)).copy(callOff = listOf(VatCallOffRow(1, "DE000000001", 1)))
        VatFixtures.codes(input).filterNot { it.startsWith("row.invoice") } shouldBe emptyList()
        val vies = VatFixtures.files(input).getValue(VatFixtures.pack.file(VatFileContent.VIES).name)
        VatFixtures.lines(vies).map { it.take(3) } shouldBe listOf("VHR", "VDR", "VTR", "CHR", "COS")
        VatFixtures.read(VatFixtures.files(input)).callOff shouldBe input.callOff
    }
}
