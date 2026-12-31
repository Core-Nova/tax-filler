package bg.taxfiller.engine.rules.vat

import bg.taxfiller.engine.model.VatLedgerName
import java.nio.charset.Charset
import java.time.YearMonth

/**
 * Checks the six VAT files against each other when a pack is loaded (at start), so a wrong column, cell, code or record
 * length stops the service instead of giving a wrong return.
 */
internal object VatPackCheck {
    fun require(pack: VatPack) {
        val problems = main(pack) + ledgers(pack) + cells(pack) + files(pack) + rules(pack) + postings(pack)
        require(problems.isEmpty()) { "vat pack files: ${problems.take(MAX_LISTED).joinToString("; ")}" }
    }

    private fun main(pack: VatPack): List<String> {
        val m = pack.main
        val periods = listOf(m.firstPeriod, m.lastPeriod, m.earlier.until, m.earlier.firstPeriod)
        val bad = periods.filter { runCatching { YearMonth.parse(it) }.isFailure }.map { "period '$it' is not YYYY-MM" }
        return bad +
            problem(m.rates.none { it.rate.compareTo(m.standardRate) == 0 }, "standardRate is not among the rates") +
            duplicates("document type", m.documentTypes.map { it.code }) +
            duplicates("operation kind", m.operationKinds.map { it.code }) +
            duplicates("member state", m.memberStates.map { it.prefix }) +
            problem(!m.registrationKinds.first().credit, "the first registration kind must be the full one") +
            m.verify.mapNotNull { n -> n.cell?.takeIf { pack.cell(it) == null }?.let { "verify ${n.key}: unknown cell $it" } } +
            m.verify.mapNotNull { n ->
                n.documentType?.takeIf { pack.documentType(it) == null }?.let { "verify ${n.key}: unknown type $it" }
            }
    }

    private fun ledgers(pack: VatPack): List<String> =
        VatLedgerName.entries.flatMap { name ->
            val ledger = pack.ledger(name)
            val amounts = ledger.amountColumns.toSet()
            duplicates("$name column", ledger.columns.map { it.column }) +
                ledger.columns.mapNotNull { c -> c.cell?.takeIf { pack.cell(it) == null }?.let { "$name ${c.column}: unknown cell $it" } } +
                (ledger.totals.keys - amounts).map { "$name: unknown total column $it" } +
                ledger.rateChecks
                    .flatMap { it.bases + it.tax }
                    .filterNot { it in amounts }
                    .map { "$name: rate check of unknown column $it" } +
                ledger.rateChecks
                    .flatMap { it.exceptKinds }
                    .filter { pack.operationKind(it) == null }
                    .map { "$name: rate check of unknown operation kind $it" }
        } +
            pack.main.registrationKinds
                .flatMap { it.salesColumns.orEmpty() }
                .filterNot { it in pack.ledger(VatLedgerName.SALES).amountColumns }
                .map { "registration kinds: unknown sales column $it" }

    private fun cells(pack: VatPack): List<String> {
        val terms = pack.returnDef.cells.flatMap { c -> c.sum.orEmpty().map { c.cell to it } }
        val unknown =
            terms.flatMap { (cell, t) ->
                listOfNotNull(t.cell, t.factor).filter { pack.cell(it) == null }.map { "cell $cell: unknown cell $it" } +
                    problem(t.cell == null && !knownColumn(pack, t.ledger, t.column), "cell $cell: unknown column ${t.ledger} ${t.column}")
            }
        val roles = VatCellRole.entries.filter { r -> pack.returnDef.cells.none { it.role == r } }.map { "no cell has the role $it" }
        val vies = pack.returnDef.vies
        val viesColumns = listOf(vies.goods, vies.triangular, vies.services).filterNot { knownColumn(pack, VatLedgerName.SALES, it) }
        val loops =
            pack.returnDef.cells
                .filter {
                    reaches(
                        pack,
                        it.cell,
                        it.cell,
                        pack.returnDef.cells.size,
                    )
                }.map { "cell ${it.cell} sums itself" }
        val single =
            problem(pack.returnDef.creditPeriods < 1, "creditPeriods must be at least 1") +
                problem(
                    pack.returnDef.cells
                        .filter { it.afterDeduction }
                        .map { it.role } != listOf(VatCellRole.REFUND),
                    "exactly one refund cell must be afterDeduction",
                ) +
                problem(pack.returnDef.cells.count { it.yearAdjustment } != 1, "exactly one cell must be yearAdjustment")
        return unknown + roles + single + viesColumns.map { "vies: unknown column $it" } + loops
    }

    private fun knownColumn(
        pack: VatPack,
        ledger: VatLedgerName?,
        column: String?,
    ): Boolean = ledger != null && column in pack.ledger(ledger).amountColumns

    /** Whether the sum of [from] uses [target], directly or through other cells ([depth] steps at most). */
    private fun reaches(
        pack: VatPack,
        from: String,
        target: String,
        depth: Int,
    ): Boolean {
        if (depth == 0) return false
        val next =
            pack
                .cell(from)
                ?.sum
                .orEmpty()
                .mapNotNull { it.cell }
        return target in next || next.any { reaches(pack, it, target, depth - 1) }
    }

    private fun files(pack: VatPack): List<String> {
        val charset = problem(!Charset.isSupported(pack.files.charset), "unknown charset ${pack.files.charset}")
        val missing = VatFileContent.entries.filter { c -> pack.files.files.none { it.content == c } }.map { "no file for $it" }
        val lengths =
            pack.files.files.flatMap { f ->
                f.records
                    .filter { r ->
                        r.fields.sumOf { it.length } != r.length
                    }.map { "${f.name} ${it.record}: the fields do not add up to ${it.length}" }
            }
        val values =
            pack.files.files.flatMap { f ->
                f.records.flatMap { r ->
                    r.fields.filterNot { knownValue(pack, f.content, it.value) }.map { "${f.name}: unknown value ${it.value}" }
                }
            }
        return charset + missing + lengths + values
    }

    private fun knownValue(
        pack: VatPack,
        content: VatFileContent,
        value: String,
    ): Boolean {
        val (kind, name) = value.split(':', limit = 2).let { it.first() to it.getOrNull(1) }
        return when (kind) {
            "cell" -> pack.cell(name.orEmpty()) != null
            "amount" -> knownColumn(pack, VatLedgerName.entries.firstOrNull { it.name == content.name }, name)
            else -> value in VatRecords.VALUES
        }
    }

    private fun rules(pack: VatPack): List<String> {
        val codes = pack.rules.map { it.code }
        return duplicates("rule", codes) +
            (VatRules.all - codes.toSet()).map { "no text for rule $it" } +
            (codes - VatRules.all).map { "no check raises rule $it" }
    }

    private fun postings(pack: VatPack): List<String> {
        val p = pack.postings
        val types = p.rules.map { it.type }.filter { it != VatPostingProposer.BY_KIND } + p.kinds.values
        val columns =
            p.rules.flatMap { r ->
                r.rows.flatMap { row ->
                    row.amounts.keys
                        .filterNot { knownColumn(pack, row.ledger, it) }
                        .map { "posting ${r.key}: unknown column $it" }
                }
            }
        val credit =
            p.credit.values
                .flatMap { listOfNotNull(it.base, it.tax, it.together) }
                .filterNot { knownColumn(pack, VatLedgerName.PURCHASES, it) }
        val persons = p.rules.flatMap { it.person } + p.undecided.map { it.person } + VatPostingProposer.PERSON_KEYS
        val reasons =
            pack.main.noVatReasons
                .map { it.code }
                .toSet() + VatPostingProposer.NONE
        return duplicates("posting rule", p.rules.map { it.key }) +
            types.filter { pack.documentType(it) == null }.map { "postings: unknown document type $it" } +
            columns +
            credit.map { "postings: unknown credit column $it" } +
            persons.filterNot { it in p.personReasons }.map { "postings: no text for person reason $it" } +
            p.rules
                .flatMap { it.condition.reasons.orEmpty() }
                .filterNot { it in reasons }
                .map { "postings: unknown reason $it" } +
            p.rules
                .filter { r -> r.rows.any { it.received } && !r.protocol }
                .map { "posting ${it.key}: a received document stands only beside a protocol" }
    }

    private fun duplicates(
        what: String,
        values: List<String>,
    ): List<String> =
        values
            .groupingBy { it }
            .eachCount()
            .filter { it.value > 1 }
            .map { "$what ${it.key} stands twice" }

    private fun problem(
        wrong: Boolean,
        text: String,
    ): List<String> = if (wrong) listOf(text) else emptyList()

    /** The most problems one message lists. */
    private const val MAX_LISTED = 10
}
