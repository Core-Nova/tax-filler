package bg.taxfiller.jurisdictions.xt

import bg.taxfiller.jurisdiction.Computation
import bg.taxfiller.jurisdiction.FilledForm
import bg.taxfiller.jurisdiction.FilledRow
import bg.taxfiller.jurisdiction.FormFiller
import bg.taxfiller.jurisdiction.JurisdictionPack
import java.math.BigDecimal
import java.util.concurrent.ConcurrentHashMap

/** Fills form XT-1 from the computation tree, row by row as `form.yaml` lists them. Reads, never changes, the computation. */
class XtFormFiller : FormFiller {
    private val packs = ConcurrentHashMap<String, XtPack>()

    override fun fill(
        pack: JurisdictionPack,
        computation: Computation,
        details: Map<String, Any?>,
    ): FilledForm {
        val files = packs.computeIfAbsent(pack.checksum) { XtPack.of(pack) }
        val rows =
            files.formRows.map { spec ->
                FilledRow(spec.code, spec.label, valueOf(computation.tree, spec.from), refs = listOf(spec.from))
            }
        return FilledForm(files.formId, rows, sections = emptyList(), attachments = emptyList(), verify = emptyList())
    }
}

/** The rows of form XT-1 for the computation's document (money as decimal strings with two places). */
internal fun formRows(
    files: XtPack,
    tree: Map<String, Any?>,
): List<XtRow> =
    files.formRows.map { spec ->
        XtRow(spec.code, spec.label.byLanguage, valueOf(tree, spec.from)?.toPlainString() ?: "0.00")
    }

private fun valueOf(
    tree: Map<String, Any?>,
    path: String,
): BigDecimal? =
    when (val value = tree[path]) {
        is BigDecimal -> value.cents()
        null -> null
        else -> value.toString().toBigDecimalOrNull()?.cents()
    }
