package bg.taxfiller.submission.render

import bg.taxfiller.submission.model.ChildrenDeclaration
import bg.taxfiller.submission.model.FilingChannelRules
import bg.taxfiller.submission.model.Preparation
import bg.taxfiller.submission.model.ReliefParties
import org.apache.pdfbox.cos.COSArray
import org.apache.pdfbox.cos.COSName
import org.apache.pdfbox.cos.COSString
import org.apache.pdfbox.pdmodel.PDDocument
import org.apache.pdfbox.pdmodel.PDPageContentStream
import java.io.ByteArrayOutputStream
import java.security.MessageDigest
import java.time.ZoneOffset
import java.time.format.DateTimeFormatter
import java.util.Calendar
import java.util.GregorianCalendar
import java.util.TimeZone

/**
 * Renders form 2001 with Apache PDFBox from the stored snapshot. Deterministic: bundled fonts, no clock,
 * and the document dates are the preparation's `created_at`.
 */
class PdfBoxFormRenderer(
    private val regularFont: ByteArray,
    private val boldFont: ByteArray,
) : FormPdfRenderer {
    override fun render(
        preparation: Preparation,
        declarations: ChildrenDeclaration?,
        parties: ReliefParties?,
    ): ByteArray =
        try {
            PDDocument().use { document ->
                val fonts = PdfFonts.load(document, regularFont, boldFont)
                writeContent(document, fonts, preparation, declarations, parties)
                writeFooters(document, fonts)
                setMetadata(document, preparation)
                setDocumentId(document, preparation)
                ByteArrayOutputStream().also { document.save(it) }.toByteArray()
            }
        } catch (e: RuntimeException) {
            throw RenderFailedException(e)
        } catch (e: java.io.IOException) {
            throw RenderFailedException(e)
        }

    private fun writeContent(
        document: PDDocument,
        fonts: PdfFonts,
        preparation: Preparation,
        declarations: ChildrenDeclaration?,
        parties: ReliefParties?,
    ) {
        val writer = PdfPageWriter(document, fonts)
        writeHeader(writer, preparation)
        val sections = FormSections.from(preparation.snapshot["computation"], preparation.currency)
        if (sections.isEmpty()) writer.note("Няма редове във формата. / The form has no rows.")
        for (section in sections) {
            writer.gap()
            writer.section(section.titleBg, section.titleEn)
            for (row in section.rows) writer.row(row.labelBg, row.labelEn, row.value)
            if (section.key == APPENDIX_10) Appendix10Parties.write(writer, preparation, parties)
        }
        AttachmentPages.write(writer, preparation, declarations)
        writer.close()
    }

    private fun writeHeader(
        writer: PdfPageWriter,
        p: Preparation,
    ) {
        val computation = p.snapshot["computation"]
        writer.title(
            "Годишна данъчна декларация по чл. 50 ЗДДФЛ — ${p.taxYear}",
            "Annual tax return under Art. 50 of the Personal Income Tax Act — ${p.taxYear}",
        )
        if (p.snapshot["corrective"]?.asBoolean() == true) {
            // the form marks a correction in the box at the top of the first page; the label's exact wording is [verify]
            writer.note(
                "Коригираща декларация (полето в началото на първа страница) / " +
                    "Corrective return (the box at the top of the first page) [verify]",
            )
        }
        writer.meta("Данъчна година / Tax year: ${p.taxYear}     Валута / Currency: ${p.currency}")
        writer.meta("Версия на правилата / Rule pack: ${p.rulePackVersion}     Версия на случая / Case version: ${p.caseVersion}")
        writer.meta("Подготвено на / Prepared at: ${STAMP.format(p.createdAt.atOffset(ZoneOffset.UTC))} UTC")
        writer.meta("Номер на подготовката / Preparation: ${p.id}")
        val appendices = computation?.get("appendices")?.map { it.asText() }.orEmpty()
        if (appendices.isNotEmpty()) writer.meta("Приложения (част III) / Appendices (Part III): ${appendices.joinToString(", ")}")
        AttachmentPages.writeList(writer, computation)
        if (FilingChannelRules.selfInsured(computation)) {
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

    /** The footer goes on every page once the page count is known. */
    private fun writeFooters(
        document: PDDocument,
        fonts: PdfFonts,
    ) {
        val total = document.numberOfPages
        for (index in 0 until total) {
            PDPageContentStream(document, document.getPage(index), PDPageContentStream.AppendMode.APPEND, true, true).use { s ->
                s.setStrokingColor(RULE_GRAY, RULE_GRAY, RULE_GRAY)
                s.setLineWidth(RULE_WIDTH)
                s.moveTo(PdfPageWriter.MARGIN, RULE_Y)
                s.lineTo(PdfPageWriter.MARGIN + PdfPageWriter.CONTENT_WIDTH, RULE_Y)
                s.stroke()
                footerText(s, fonts, PdfTexts.FOOTER_BG, PdfPageWriter.MARGIN, BG_Y)
                footerText(s, fonts, PdfTexts.FOOTER_EN, PdfPageWriter.MARGIN, EN_Y)
                val pages = "стр. ${index + 1} / $total · page ${index + 1} / $total"
                val width = fonts.regular.getStringWidth(PdfPageWriter.clean(pages, fonts.regular)) / UNITS * FOOTER_SIZE
                footerText(s, fonts, pages, PdfPageWriter.MARGIN + PdfPageWriter.CONTENT_WIDTH - width, BG_Y)
            }
        }
    }

    private fun footerText(
        s: PDPageContentStream,
        fonts: PdfFonts,
        text: String,
        x: Float,
        y: Float,
    ) {
        s.setNonStrokingColor(FOOTER_GRAY, FOOTER_GRAY, FOOTER_GRAY)
        s.beginText()
        s.setFont(fonts.regular, FOOTER_SIZE)
        s.newLineAtOffset(x, y)
        s.showText(PdfPageWriter.clean(text, fonts.regular))
        s.endText()
    }

    private fun setMetadata(
        document: PDDocument,
        p: Preparation,
    ) {
        val stamp = GregorianCalendar(TimeZone.getTimeZone("UTC")).apply { timeInMillis = p.createdAt.toEpochMilli() }
        document.documentInformation.apply {
            title = "Form 2001 ${p.taxYear} (prepared, not filed)"
            subject = "Prepared, not filed with the NRA"
            creator = "taxfiller submission-service"
            producer = "Apache PDFBox"
            creationDate = stamp
            modificationDate = stamp.clone() as Calendar
        }
    }

    /** PDFBox would otherwise derive the trailer ID from the clock, so two renders would differ. */
    private fun setDocumentId(
        document: PDDocument,
        p: Preparation,
    ) {
        val digest = MessageDigest.getInstance("MD5").digest("${p.id}:${p.snapshotSha256}".toByteArray(Charsets.UTF_8))
        val id = COSString(digest)
        document.document.trailer.setItem(
            COSName.ID,
            COSArray().apply {
                add(id)
                add(id)
            },
        )
    }

    private companion object {
        const val APPENDIX_10 = "app.10"
        val STAMP: DateTimeFormatter = DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm")
        const val UNITS = 1000f
        const val FOOTER_SIZE = 7.5f
        const val FOOTER_GRAY = 0.35f
        const val RULE_GRAY = 0.6f
        const val RULE_WIDTH = 0.5f
        const val RULE_Y = 58f
        const val BG_Y = 46f
        const val EN_Y = 35f
    }
}
