package bg.taxfiller.engine.rules.vat

import bg.taxfiller.engine.model.VatLedgerName
import bg.taxfiller.engine.model.VatVies
import bg.taxfiller.engine.model.VatViesRow

/** The VIES declaration of a month (TX10): one line per partner from the sales ledger, or the lines the caller sent. */
internal object VatViesBuilder {
    fun build(month: VatMonth): VatVies {
        val derived = derive(month)
        val rows = month.input.vies ?: derived
        return VatVies(
            required = derived.isNotEmpty() || month.input.callOff.isNotEmpty() || hasCallOffRows(month),
            derived = month.input.vies == null,
            rows = rows,
            callOff = month.input.callOff,
            goods = rows.map { it.goods }.total(),
            triangular = rows.map { it.triangular }.total(),
            services = rows.map { it.services }.total(),
            total = rows.flatMap { listOf(it.goods, it.triangular, it.services) }.total(),
        )
    }

    /** Call-off stock sent in the sales ledger is declared in section Г of VIES. */
    fun hasCallOffRows(month: VatMonth): Boolean =
        month.rows(VatLedgerName.SALES).any { month.pack.documentType(it.documentType)?.role == VatDocumentRole.CALL_OFF }

    private fun derive(month: VatMonth): List<VatViesRow> {
        val def = month.pack.returnDef.vies
        val columns = listOf(def.goods, def.triangular, def.services)
        return month
            .rows(VatLedgerName.SALES)
            .filter { row -> month.counts(VatLedgerName.SALES, row) && columns.any { !row.amount(it).isZero() } }
            .groupBy {
                it.partnerId
                    .orEmpty()
                    .filterNot(Char::isWhitespace)
                    .uppercase()
            }.map { (partner, rows) -> partner to columns.map { c -> rows.map { it.amount(c) }.total() } }
            .filter { (_, sums) -> sums.any { !it.isZero() } }
            .mapIndexed { i, (partner, sums) -> VatViesRow(i + 1, partner, sums[0], sums[1], sums[2]) }
    }
}
