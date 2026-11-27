package bg.taxfiller.submission.render

import bg.taxfiller.submission.model.ChildrenDeclaration
import bg.taxfiller.submission.model.Preparation
import bg.taxfiller.submission.model.ReliefParties

/** Lays a stored preparation out as a PDF. Never calculates or changes a value. */
interface FormPdfRenderer {
    /**
     * Throws [RenderFailedException] when the snapshot cannot be laid out. [declarations], when given, pre-fill the
     * sheets of forms 2005 and 2006, and [parties] the spouse and the home address of Appendix 10; none of them is part
     * of the snapshot.
     */
    fun render(
        preparation: Preparation,
        declarations: ChildrenDeclaration? = null,
        parties: ReliefParties? = null,
    ): ByteArray
}

class RenderFailedException(
    cause: Throwable,
) : RuntimeException("the preparation could not be rendered", cause)

/** The visible footer, on every page. */
object PdfTexts {
    const val FOOTER_BG = "Подготвено, не е подадено в НАП. Не е разписка от НАП."
    const val FOOTER_EN = "Prepared, not filed with the NRA. Not an NRA receipt."
}
