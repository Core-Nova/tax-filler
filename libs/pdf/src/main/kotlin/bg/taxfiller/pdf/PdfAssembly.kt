package bg.taxfiller.pdf

import org.apache.pdfbox.cos.COSArray
import org.apache.pdfbox.cos.COSName
import org.apache.pdfbox.cos.COSString
import org.apache.pdfbox.pdmodel.PDDocument
import org.apache.pdfbox.pdmodel.PDPageContentStream
import java.io.ByteArrayOutputStream
import java.io.IOException
import java.security.MessageDigest
import java.time.Instant
import java.util.Calendar
import java.util.GregorianCalendar
import java.util.TimeZone

/**
 * The document information of a PDF. [created] is both the creation and the modification date: callers pass a stored
 * time, never the clock, so the same input gives the same bytes.
 */
data class PdfInfo(
    val title: String,
    val subject: String,
    val creator: String,
    val created: Instant,
    val producer: String = "Apache PDFBox",
)

/**
 * The footer every page gets once the page count is known: a rule, then [lines] (small, gray, one under the other) and
 * on the first line's right the page label, `pageLabel(page, pages)` with the page counted from 1.
 */
class PdfFooter(
    val lines: List<String>,
    val pageLabel: (page: Int, pages: Int) -> String,
)

/** A document could not be built (a font, the content or saving failed). */
class PdfBuildException(
    cause: Throwable,
) : RuntimeException("the PDF could not be built", cause)

/**
 * Builds a whole PDF: embeds the fonts, lets the caller write the content with a [PdfPageWriter], adds the [PdfFooter]
 * on every page, sets the [PdfInfo] and a document id derived from [idSeed] (PDFBox would otherwise derive it from the
 * clock). Deterministic: the same arguments give the same bytes.
 */
object PdfAssembly {
    private const val UNITS = 1000f
    private const val FOOTER_SIZE = 7.5f
    private const val FOOTER_GRAY = 0.35f
    private const val RULE_GRAY = 0.6f
    private const val RULE_WIDTH = 0.5f
    private const val RULE_Y = 58f
    private const val FIRST_LINE_Y = 46f
    private const val LINE_STEP = 11f

    /**
     * The PDF bytes. [fonts] embeds the faces (default: the bundled ones); [content] writes the pages and must not
     * close the writer. Throws [PdfBuildException] when anything fails.
     */
    @Suppress("TooGenericExceptionCaught") // PDFBox and the caller's content lambda throw unchecked errors; all are wrapped
    fun build(
        info: PdfInfo,
        footer: PdfFooter,
        idSeed: String,
        fonts: (PDDocument) -> PdfFonts = PdfFonts::bundled,
        content: (PdfPageWriter) -> Unit,
    ): ByteArray =
        try {
            PDDocument().use { document ->
                val faces = fonts(document)
                val writer = PdfPageWriter(document, faces)
                content(writer)
                writer.close()
                writeFooters(document, faces, footer)
                setInfo(document, info)
                setDocumentId(document, idSeed)
                ByteArrayOutputStream().also { document.save(it) }.toByteArray()
            }
        } catch (e: RuntimeException) {
            throw PdfBuildException(e)
        } catch (e: IOException) {
            throw PdfBuildException(e)
        }

    private fun writeFooters(
        document: PDDocument,
        fonts: PdfFonts,
        footer: PdfFooter,
    ) {
        val total = document.numberOfPages
        for (index in 0 until total) {
            PDPageContentStream(document, document.getPage(index), PDPageContentStream.AppendMode.APPEND, true, true).use { s ->
                s.setStrokingColor(RULE_GRAY, RULE_GRAY, RULE_GRAY)
                s.setLineWidth(RULE_WIDTH)
                s.moveTo(PdfPageWriter.MARGIN, RULE_Y)
                s.lineTo(PdfPageWriter.MARGIN + PdfPageWriter.CONTENT_WIDTH, RULE_Y)
                s.stroke()
                footer.lines.forEachIndexed { i, line -> footerText(s, fonts, line, PdfPageWriter.MARGIN, FIRST_LINE_Y - i * LINE_STEP) }
                val label = footer.pageLabel(index + 1, total)
                val width = fonts.regular.getStringWidth(PdfPageWriter.clean(label, fonts.regular)) / UNITS * FOOTER_SIZE
                footerText(s, fonts, label, PdfPageWriter.MARGIN + PdfPageWriter.CONTENT_WIDTH - width, FIRST_LINE_Y)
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

    private fun setInfo(
        document: PDDocument,
        info: PdfInfo,
    ) {
        val stamp = GregorianCalendar(TimeZone.getTimeZone("UTC")).apply { timeInMillis = info.created.toEpochMilli() }
        document.documentInformation.apply {
            title = info.title
            subject = info.subject
            creator = info.creator
            producer = info.producer
            creationDate = stamp
            modificationDate = stamp.clone() as Calendar
        }
    }

    private fun setDocumentId(
        document: PDDocument,
        seed: String,
    ) {
        val digest = MessageDigest.getInstance("MD5").digest(seed.toByteArray(Charsets.UTF_8))
        val id = COSString(digest)
        document.document.trailer.setItem(
            COSName.ID,
            COSArray().apply {
                add(id)
                add(id)
            },
        )
    }
}
