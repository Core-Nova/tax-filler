package bg.taxfiller.submission.render

import bg.taxfiller.submission.model.Preparation
import bg.taxfiller.submission.model.RenderedForm

/**
 * Prints a stored preparation as the PDF of its jurisdiction's return (CY15: through the country adapter's form printer,
 * never code of a country here). Never calculates or changes a value.
 */
interface FormPdfRenderer {
    /** The personal details (`DetailSources` of libs/jurisdiction) the printout needs, read at download time. */
    fun detailSources(preparation: Preparation): Set<String>

    /**
     * The PDF and its file name. [details] are the answers read at download time by source name; none of them is part
     * of the snapshot. Throws [RenderFailedException] when the snapshot cannot be printed.
     */
    fun render(
        preparation: Preparation,
        details: Map<String, Map<String, Any?>> = emptyMap(),
    ): RenderedForm
}

class RenderFailedException(
    cause: Throwable,
) : RuntimeException("the preparation could not be rendered", cause)
