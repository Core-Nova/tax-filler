package bg.taxfiller.submission.render

import org.apache.pdfbox.pdmodel.PDDocument
import org.apache.pdfbox.pdmodel.PDPage
import org.apache.pdfbox.pdmodel.PDPageContentStream
import org.apache.pdfbox.pdmodel.common.PDRectangle
import org.apache.pdfbox.pdmodel.font.PDFont
import org.apache.pdfbox.pdmodel.font.PDType0Font
import java.io.InputStream

/** The two embedded faces (DejaVu Sans, which has the Cyrillic and euro glyphs). */
class PdfFonts(
    val regular: PDFont,
    val bold: PDFont,
) {
    companion object {
        fun load(
            document: PDDocument,
            regularBytes: ByteArray,
            boldBytes: ByteArray,
        ): PdfFonts = PdfFonts(load(document, regularBytes.inputStream()), load(document, boldBytes.inputStream()))

        private fun load(
            document: PDDocument,
            stream: InputStream,
        ): PDFont = stream.use { PDType0Font.load(document, it, true) }
    }
}

/** Face, size and gray level (0 black, 1 white) of a piece of text. */
class Style(
    val font: PDFont,
    val size: Float,
    val gray: Float,
)

/**
 * Writes lines and rows top to bottom and starts a new page when the next block does not fit.
 * Call [close] last: it draws nothing itself, the footer is added by the renderer once the page count is known.
 */
class PdfPageWriter(
    private val document: PDDocument,
    private val fonts: PdfFonts,
) {
    private var stream: PDPageContentStream? = null
    private var y = 0f

    init {
        newPage()
    }

    fun title(
        bg: String,
        en: String,
    ) {
        lines(bg, Style(fonts.bold, TITLE_SIZE, BLACK))
        lines(en, Style(fonts.regular, SMALL_SIZE + 1f, GRAY))
        y -= GAP
    }

    fun meta(text: String) = lines(text, Style(fonts.regular, SMALL_SIZE + 1f, BLACK))

    fun note(text: String) = lines(text, Style(fonts.regular, SMALL_SIZE, GRAY))

    /** Starts a new page now (an attachment sheet begins on its own page). */
    fun pageBreak() = newPage()

    fun gap() {
        y -= GAP
    }

    fun section(
        bg: String,
        en: String,
    ) {
        ensure(SECTION_HEIGHT + MIN_ROW_HEIGHT)
        val s = stream!!
        s.setNonStrokingColor(SHADE, SHADE, SHADE)
        s.addRect(MARGIN, y - SECTION_HEIGHT + SECTION_PAD, CONTENT_WIDTH, SECTION_HEIGHT)
        s.fill()
        text(s, "$bg / $en", Style(fonts.bold, SECTION_SIZE, BLACK), MARGIN + PAD, y - SECTION_HEIGHT + SECTION_PAD + 5f)
        y -= SECTION_HEIGHT + SECTION_PAD
    }

    fun row(
        labelBg: String,
        labelEn: String,
        value: String,
    ) {
        val bg = wrap(labelBg, fonts.regular, ROW_SIZE, LABEL_WIDTH)
        val en = if (labelEn.isBlank() || labelEn == labelBg) emptyList() else wrap(labelEn, fonts.regular, EN_SIZE, LABEL_WIDTH)
        val height = bg.size * ROW_LEADING + en.size * EN_LEADING + ROW_PAD * 2
        ensure(height)
        val s = stream!!
        var line = y - ROW_PAD - ROW_SIZE
        val valueText = clean(value, fonts.bold)
        val valueWidth = fonts.bold.getStringWidth(valueText) / UNITS * ROW_SIZE
        text(s, valueText, Style(fonts.bold, ROW_SIZE, BLACK), MARGIN + CONTENT_WIDTH - PAD - valueWidth, line)
        for (l in bg) {
            text(s, l, Style(fonts.regular, ROW_SIZE, BLACK), MARGIN + PAD, line)
            line -= ROW_LEADING
        }
        line += ROW_LEADING - EN_LEADING
        for (l in en) {
            text(s, l, Style(fonts.regular, EN_SIZE, GRAY), MARGIN + PAD, line)
            line -= EN_LEADING
        }
        y -= height
        s.setStrokingColor(RULE, RULE, RULE)
        s.setLineWidth(RULE_WIDTH)
        s.moveTo(MARGIN, y)
        s.lineTo(MARGIN + CONTENT_WIDTH, y)
        s.stroke()
    }

    fun close() {
        stream?.close()
        stream = null
    }

    private fun lines(
        raw: String,
        style: Style,
    ) {
        for (l in wrap(raw, style.font, style.size, CONTENT_WIDTH)) {
            ensure(style.size * LEADING_FACTOR)
            y -= style.size * LEADING_FACTOR
            text(stream!!, l, style, MARGIN, y)
        }
    }

    private fun ensure(height: Float) {
        if (y - height < BOTTOM) newPage()
    }

    private fun newPage() {
        stream?.close()
        val page = PDPage(PDRectangle.A4)
        document.addPage(page)
        stream = PDPageContentStream(document, page)
        y = PDRectangle.A4.height - MARGIN
    }

    private fun text(
        s: PDPageContentStream,
        value: String,
        style: Style,
        x: Float,
        baseline: Float,
    ) {
        s.setNonStrokingColor(style.gray, style.gray, style.gray)
        s.beginText()
        s.setFont(style.font, style.size)
        s.newLineAtOffset(x, baseline)
        s.showText(clean(value, style.font))
        s.endText()
    }

    private fun wrap(
        raw: String,
        font: PDFont,
        size: Float,
        width: Float,
    ): List<String> {
        val out = mutableListOf<String>()
        var current = ""
        for (word in clean(raw, font).split(' ').filter { it.isNotEmpty() }) {
            val candidate = if (current.isEmpty()) word else "$current $word"
            if (font.getStringWidth(candidate) / UNITS * size <= width) {
                current = candidate
            } else {
                if (current.isNotEmpty()) out += current
                current = word
            }
        }
        if (current.isNotEmpty()) out += current
        return out.ifEmpty { listOf("") }
    }

    companion object {
        const val MARGIN = 50f
        const val CONTENT_WIDTH = 495f
        private const val BOTTOM = 78f
        private const val UNITS = 1000f
        private const val TITLE_SIZE = 15f
        private const val SMALL_SIZE = 8f
        private const val ROW_SIZE = 9.5f
        private const val EN_SIZE = 7.5f
        private const val ROW_LEADING = 12f
        private const val EN_LEADING = 9.5f
        private const val ROW_PAD = 3.5f
        private const val MIN_ROW_HEIGHT = 30f
        private const val SECTION_HEIGHT = 18f
        private const val SECTION_PAD = 4f
        private const val SECTION_SIZE = 10.5f
        private const val LABEL_WIDTH = 340f
        private const val PAD = 5f
        private const val GAP = 8f
        private const val LEADING_FACTOR = 1.35f
        private const val BLACK = 0f
        private const val GRAY = 0.38f
        private const val SHADE = 0.9f
        private const val RULE = 0.8f
        private const val RULE_WIDTH = 0.4f

        /** Control characters become spaces and glyphs the font lacks become `?`, so printing never throws. */
        fun clean(
            raw: String,
            font: PDFont,
        ): String {
            val out = StringBuilder()
            raw.codePoints().forEach { cp ->
                val ch = String(Character.toChars(cp))
                out.append(
                    if (Character.isISOControl(cp)) {
                        " "
                    } else if (encodable(font, ch)) {
                        ch
                    } else {
                        "?"
                    },
                )
            }
            return out.toString()
        }

        private fun encodable(
            font: PDFont,
            ch: String,
        ): Boolean = runCatching { font.encode(ch) }.isSuccess
    }
}
