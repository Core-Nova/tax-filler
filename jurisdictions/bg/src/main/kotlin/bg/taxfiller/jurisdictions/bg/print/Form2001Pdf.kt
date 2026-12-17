package bg.taxfiller.jurisdictions.bg.print

import bg.taxfiller.jurisdictions.bg.BgFilingChannels
import bg.taxfiller.pdf.PdfAssembly
import bg.taxfiller.pdf.PdfFooter
import bg.taxfiller.pdf.PdfInfo
import bg.taxfiller.pdf.PdfPageWriter
import java.time.ZoneOffset
import java.time.format.DateTimeFormatter

/**
 * Lays form 2001 out with libs/pdf from the stored snapshot (moved from submission-service in CY15). Deterministic: the
 * bundled fonts, no clock, the document dates are the preparation's creation time and the document id comes from the
 * preparation's id and snapshot hash. The title, footer, page label and document information come from the pack
 * ([PrintTexts]). Never calculates or changes a value.
 */
internal class Form2001Pdf(
    private val texts: PrintTexts,
) {
    fun render(
        job: PrintJob,
        declarations: ChildrenDeclaration?,
        parties: ReliefParties?,
    ): ByteArray {
        val info = PdfInfo(texts.documentTitle(job.taxYear), texts.documentSubject(), job.creator, job.createdAt)
        val footer = PdfFooter(texts.footer(), texts::pageLabel)
        return PdfAssembly.build(info, footer, "${job.documentId}:${job.snapshotSha256}") { writer ->
            writeContent(writer, job, declarations, parties)
        }
    }

    private fun writeContent(
        writer: PdfPageWriter,
        job: PrintJob,
        declarations: ChildrenDeclaration?,
        parties: ReliefParties?,
    ) {
        writeHeader(writer, job)
        val sections = FormSections.from(job.snapshot["computation"], job.currency)
        if (sections.isEmpty()) writer.note("Няма редове във формата. / The form has no rows.")
        for (section in sections) {
            writer.gap()
            writer.section(section.titleBg, section.titleEn)
            for (row in section.rows) writer.row(row.labelBg, row.labelEn, row.value)
            if (section.key == APPENDIX_10) Appendix10Parties.write(writer, job, parties)
        }
        AttachmentPages.write(writer, job, declarations)
    }

    private fun writeHeader(
        writer: PdfPageWriter,
        job: PrintJob,
    ) {
        val computation = job.snapshot["computation"]
        val (titleBg, titleEn) = texts.title(job.taxYear)
        writer.title(titleBg, titleEn)
        if (job.snapshot["corrective"]?.asBoolean() == true) {
            // the form marks a correction in the box at the top of the first page; the label's exact wording is [verify]
            writer.note(
                "Коригираща декларация (полето в началото на първа страница) / " +
                    "Corrective return (the box at the top of the first page) [verify]",
            )
        }
        writer.meta("Данъчна година / Tax year: ${job.taxYear}     Валута / Currency: ${job.currency}")
        writer.meta("Версия на правилата / Rule pack: ${job.packVersion}     Версия на случая / Case version: ${job.caseVersion}")
        writer.meta("Подготвено на / Prepared at: ${STAMP.format(job.createdAt.atOffset(ZoneOffset.UTC))} UTC")
        writer.meta("Номер на подготовката / Preparation: ${job.documentId}")
        val appendices = computation?.get("appendices")?.map { it.asText() }.orEmpty()
        if (appendices.isNotEmpty()) writer.meta("Приложения (част III) / Appendices (Part III): ${appendices.joinToString(", ")}")
        AttachmentPages.writeList(writer, computation)
        if (BgFilingChannels.selfInsured(job.computation)) {
            writer.note(
                "Самоосигуряващите се лица подават декларацията само по електронен път (чл. 53, ал. 7 ЗДДФЛ). / " +
                    "Self-insured persons file the return electronically only (Art. 53(7) of the Personal Income Tax Act).",
            )
        }
        if ((computation?.get("verify")?.size() ?: 0) > 0) {
            writer.note(
                "Част от параметрите са предварителни и подлежат на проверка. Това не е правна консултация. / " +
                    "Some parameters are provisional and must be verified. This is not legal advice.",
            )
        }
    }

    private companion object {
        const val APPENDIX_10 = "app.10"
        val STAMP: DateTimeFormatter = DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm")
    }
}
