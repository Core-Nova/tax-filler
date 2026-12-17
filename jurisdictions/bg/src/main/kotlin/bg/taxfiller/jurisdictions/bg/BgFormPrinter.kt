package bg.taxfiller.jurisdictions.bg

import bg.taxfiller.jurisdiction.DetailSources
import bg.taxfiller.jurisdiction.FormPrintException
import bg.taxfiller.jurisdiction.FormPrinter
import bg.taxfiller.jurisdiction.JurisdictionPack
import bg.taxfiller.jurisdiction.PrintRequest
import bg.taxfiller.jurisdiction.PrintedForm
import bg.taxfiller.jurisdictions.bg.print.DetailsReader
import bg.taxfiller.jurisdictions.bg.print.Form2001Pdf
import bg.taxfiller.jurisdictions.bg.print.PartiesNeeded
import bg.taxfiller.jurisdictions.bg.print.PrintJob
import bg.taxfiller.jurisdictions.bg.print.PrintTexts
import bg.taxfiller.pdf.PdfBuildException
import java.util.concurrent.ConcurrentHashMap

/**
 * Prints form 2001 (CY15; the layout moved here from submission-service): the rows of the stored computation by part
 * and appendix, the spouse and the repaired home of Appendix 10 and the helper sheets of forms 2005 and 2006, with the
 * title, footer and file name from the pack's `messages.yaml` (`pdf`). The personal data come from the request's
 * details ([detailSources] says which); they are used only when they belong to the preparation's case version.
 */
class BgFormPrinter : FormPrinter {
    private val texts = ConcurrentHashMap<String, PrintTexts>()

    override fun detailSources(snapshot: Map<String, Any?>): Set<String> {
        val computation = PrintJob.tree(snapshot)["computation"]
        val attached = computation?.get("attachments")?.map { it.path("id").asText() }.orEmpty()
        return buildSet {
            if (attached.any { it in DECLARATION_FORMS }) add(DetailSources.CHILDREN)
            if (PartiesNeeded.of(computation).any) add(DetailSources.CASE_DETAILS)
        }
    }

    override fun print(
        pack: JurisdictionPack,
        request: PrintRequest,
    ): PrintedForm =
        try {
            val texts = textsOf(pack)
            val job = PrintJob.of(request)
            val declarations = DetailsReader.children(request.details[DetailSources.CHILDREN])
            val parties = DetailsReader.parties(request.details[DetailSources.CASE_DETAILS])
            PrintedForm(Form2001Pdf(texts).render(job, declarations, parties), texts.fileName(job.taxYear))
        } catch (e: PdfBuildException) {
            throw FormPrintException(e)
        } catch (e: IllegalStateException) {
            throw FormPrintException(e)
        } catch (e: IllegalArgumentException) {
            throw FormPrintException(e)
        }

    /** The texts of a pack, parsed once per pack (packs never change). */
    private fun textsOf(pack: JurisdictionPack): PrintTexts =
        texts.computeIfAbsent(pack.checksum) {
            PrintTexts.parse(pack.read(PrintTexts.FILE) ?: throw IllegalStateException("the pack has no ${PrintTexts.FILE}"))
        }

    private companion object {
        val DECLARATION_FORMS = setOf("2005", "2006")
    }
}
