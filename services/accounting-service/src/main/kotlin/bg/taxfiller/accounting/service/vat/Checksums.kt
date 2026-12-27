package bg.taxfiller.accounting.service.vat

import bg.taxfiller.accounting.model.vat.ComputedReturn
import bg.taxfiller.accounting.model.vat.ReturnFile
import bg.taxfiller.accounting.service.month.sha256

/** SHA-256 over what a month was closed with, so a later change of a stored row can be seen. */
internal object Checksums {
    /** Over the pack, every cell in the order of the form and the files by name: independent of how JSON is written. */
    fun ofReturn(
        result: ComputedReturn,
        files: List<ReturnFile>,
    ): String {
        val lines =
            listOf("pack ${result.packVersion} ${result.packChecksum} ${result.currency}") +
                result.cells.map { "cell ${it.cell} ${it.amount.toPlainString()}" } +
                files.sortedBy { it.name }.map { "file ${it.name} ${it.sha256}" }
        return sha256(lines.joinToString("\n").toByteArray())
    }
}
