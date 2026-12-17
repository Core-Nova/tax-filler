package bg.taxfiller.jurisdictions.xt

import bg.taxfiller.jurisdiction.FormPrintException
import bg.taxfiller.jurisdiction.FormPrinter
import bg.taxfiller.jurisdiction.JurisdictionPack
import bg.taxfiller.jurisdiction.PrintRequest
import bg.taxfiller.jurisdiction.PrintedForm
import bg.taxfiller.pdf.MoneyFormat
import bg.taxfiller.pdf.MoneyStyle
import bg.taxfiller.pdf.PdfAssembly
import bg.taxfiller.pdf.PdfBuildException
import bg.taxfiller.pdf.PdfFooter
import bg.taxfiller.pdf.PdfInfo
import bg.taxfiller.pdf.PdfPageWriter

/**
 * Prints form XT-1 (fictional) on the shared PDF tools of libs/pdf: the rows of the stored computation (`formRows`), with
 * the title, footer, page label, document information and file name from the pack's `messages.yaml` section `pdf`, in the
 * pack's default language (the first of its `languages`, CY19). Needs no personal details. Deterministic: the same
 * request and pack give the same bytes.
 */
class XtFormPrinter : FormPrinter {
    override fun detailSources(snapshot: Map<String, Any?>): Set<String> = emptySet()

    override fun print(
        pack: JurisdictionPack,
        request: PrintRequest,
    ): PrintedForm =
        try {
            val files = XtPack.of(pack)
            val languages = pack.header.languages
            val text = { key: String -> files.text(PDF, key).inLanguage(null, languages).fill(request) }
            val rows = rowsOf(request.snapshot)
            val bytes =
                PdfAssembly.build(
                    info = PdfInfo(text("document_title"), text("document_subject"), request.creator, request.createdAt),
                    footer = PdfFooter(listOf(text("footer"))) { page, pages -> text("page").page(page, pages) },
                    idSeed = "${request.documentId}:${request.snapshotSha256}",
                ) { writer -> write(writer, text("title"), request, rows.map { it to label(it, languages) }) }
            PrintedForm(bytes, text("file_name"))
        } catch (e: PdfBuildException) {
            throw FormPrintException(e)
        } catch (e: IllegalStateException) {
            throw FormPrintException(e)
        } catch (e: IllegalArgumentException) {
            throw FormPrintException(e)
        }

    private fun write(
        writer: PdfPageWriter,
        title: String,
        request: PrintRequest,
        rows: List<Pair<Map<*, *>, String>>,
    ) {
        writer.title(title, "")
        writer.meta("${request.jurisdiction} · ${request.packVersion} · ${request.documentId}")
        rows.forEach { (row, label) ->
            writer.row("${row["code"]}. $label", "", MONEY.format(row["value"]?.toString().orEmpty(), request.currency))
        }
    }

    /** The row's label (a LocalText map in the stored computation) in the pack's default language, by the fallback rule. */
    private fun label(
        row: Map<*, *>,
        languages: List<String>,
    ): String =
        (row["label"] as? Map<*, *>)
            ?.takeIf { it.isNotEmpty() }
            ?.let { XtPack.localText(it).inLanguage(null, languages) }
            .orEmpty()

    private fun rowsOf(snapshot: Map<String, Any?>): List<Map<*, *>> {
        val computation = snapshot["computation"] as? Map<*, *> ?: error("the snapshot has no computation")
        val rows = computation["formRows"] as? List<*> ?: error("the computation has no formRows")
        return rows.map { it as? Map<*, *> ?: error("a form row is not an object") }
    }

    private fun String.fill(request: PrintRequest): String = replace("{year}", request.jurisdiction.taxYear.toString())

    private fun String.page(
        page: Int,
        pages: Int,
    ): String = replace("{page}", page.toString()).replace("{pages}", pages.toString())

    private companion object {
        const val PDF = "pdf"
        val MONEY = MoneyFormat(MoneyStyle(group = ",", decimal = ".", symbols = emptyMap(), symbolAfter = false))
    }
}
