package bg.taxfiller.submission.render

import bg.taxfiller.submission.model.Preparation

/** Lays a stored preparation out as a PDF. Never calculates or changes a value. */
interface FormPdfRenderer {
    /** Throws [RenderFailedException] when the snapshot cannot be laid out. */
    fun render(preparation: Preparation): ByteArray
}

class RenderFailedException(
    cause: Throwable,
) : RuntimeException("the preparation could not be rendered", cause)

/** The visible footer, on every page. */
object PdfTexts {
    const val FOOTER_BG = "Подготвено, не е подадено в НАП. Не е разписка от НАП."
    const val FOOTER_EN = "Prepared, not filed with the NRA. Not an NRA receipt."
}
