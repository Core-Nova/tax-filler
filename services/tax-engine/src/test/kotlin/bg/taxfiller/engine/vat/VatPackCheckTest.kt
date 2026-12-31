package bg.taxfiller.engine.vat

import bg.taxfiller.engine.model.VatLedgerName
import bg.taxfiller.engine.rules.vat.VatFilesDef
import bg.taxfiller.engine.rules.vat.VatMain
import bg.taxfiller.engine.rules.vat.VatPack
import bg.taxfiller.engine.rules.vat.VatPackCheck
import bg.taxfiller.engine.rules.vat.VatPostingsDef
import bg.taxfiller.engine.rules.vat.VatReturnDef
import bg.taxfiller.engine.rules.vat.VatRulesDef
import bg.taxfiller.engine.rules.vat.VatTerm
import io.kotest.assertions.throwables.shouldThrow
import io.kotest.matchers.string.shouldContain
import org.junit.jupiter.api.DynamicTest
import org.junit.jupiter.api.TestFactory

/** TX10: a mistake in the VAT files of a pack stops the service at start and says where it is. */
class VatPackCheckTest {
    private val good = VatFixtures.pack

    private fun pack(
        main: VatMain = good.main,
        returnDef: VatReturnDef = good.returnDef,
        files: VatFilesDef = good.files,
        rules: VatRulesDef = VatRulesDef(good.rules),
        postings: VatPostingsDef = good.postings,
    ) = VatPack(main, good.ledgers, returnDef, files, rules, postings)

    private fun cellWith(
        cell: String,
        term: VatTerm,
    ) = good.returnDef.copy(cells = good.returnDef.cells.map { if (it.cell == cell) it.copy(sum = listOf(term)) else it })

    private fun salesExcept(kind: String): VatPack {
        val sales = good.ledger(VatLedgerName.SALES)
        val changed = sales.copy(rateChecks = sales.rateChecks.map { it.copy(exceptKinds = listOf(kind)) })
        val ledgers = good.ledgers + (VatLedgerName.SALES to changed)
        return VatPack(good.main, ledgers, good.returnDef, good.files, VatRulesDef(good.rules), good.postings)
    }

    private fun shorterFile() =
        good.files.copy(
            files =
                good.files.files.mapIndexed { i, f ->
                    if (i == 0) f.copy(records = f.records.map { it.copy(length = it.length - 1) }) else f
                },
        )

    @TestFactory
    fun `a pack file that does not agree with the others is refused`(): List<DynamicTest> =
        listOf(
            "unknown column" to pack(returnDef = cellWith("11", VatTerm(VatLedgerName.SALES, "77"))),
            "unknown cell" to pack(returnDef = cellWith("01", VatTerm(cell = "77"))),
            "cell 20 sums itself" to pack(returnDef = cellWith("21", VatTerm(cell = "20"))),
            "do not add up" to pack(files = shorterFile()),
            "no text for rule" to pack(rules = VatRulesDef(good.rules.drop(1))),
            "standardRate" to pack(main = good.main.copy(standardRate = "19".toBigDecimal())),
            "stands twice" to pack(main = good.main.copy(documentTypes = good.main.documentTypes + good.main.documentTypes.first())),
            "is not YYYY-MM" to pack(main = good.main.copy(lastPeriod = "2028")),
            "no text for person reason" to pack(postings = good.postings.copy(personReasons = emptyMap())),
            "unknown operation kind 77" to salesExcept("77"),
            "only beside a protocol" to pack(postings = good.postings.copy(rules = good.postings.rules.map { it.copy(protocol = false) })),
            "unknown document type" to pack(postings = good.postings.copy(rules = good.postings.rules.map { it.copy(type = "98") })),
        ).map { (message, broken) ->
            DynamicTest.dynamicTest(message) {
                shouldThrow<IllegalArgumentException> { VatPackCheck.require(broken) }.message!! shouldContain
                    message
            }
        }
}
