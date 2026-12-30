package bg.taxfiller.submission.service

import bg.taxfiller.security.Principal
import bg.taxfiller.submission.model.RenderedForm
import bg.taxfiller.submission.render.FormPdfRenderer
import bg.taxfiller.submission.render.RenderFailedException
import org.slf4j.LoggerFactory
import org.springframework.stereotype.Service
import java.util.UUID

/** Renders the PDF of a stored preparation on each request; nothing rendered is kept, so it goes with the preparation. */
@Service
class PreparationFormService(
    private val preparations: PreparationService,
    private val factory: PreparationFactory,
    private val renderer: FormPdfRenderer,
    private val declarationSource: DeclarationSource,
) {
    private val log = LoggerFactory.getLogger(PreparationFormService::class.java)

    /**
     * The PDF of a preparation, printed by its jurisdiction's adapter from the stored snapshot after checking the
     * snapshot is intact ([FormPdfRenderer]). The personal details the printout needs (for Bulgaria: the children of
     * forms 2005 and 2006, the spouse and the repaired home's address of Appendix 10) are read from filing-service with
     * the caller's own token on each download ([DeclarationSource]). Nothing of them is stored or logged here.
     */
    fun form(
        principal: Principal,
        bearerToken: String,
        id: UUID,
    ): RenderedForm {
        val preparation = preparations.get(principal, id)
        if (!factory.isIntact(preparation)) {
            log.error("snapshot of preparation {} does not match its stored hash", preparation.id)
            throw renderFailed()
        }
        try {
            val details = declarationSource.details(preparation, bearerToken, renderer.detailSources(preparation))
            return renderer.render(preparation, details)
        } catch (e: RenderFailedException) {
            log.error("preparation {} could not be rendered: {}", preparation.id, e.cause?.javaClass?.simpleName)
            throw renderFailed()
        }
    }
}
