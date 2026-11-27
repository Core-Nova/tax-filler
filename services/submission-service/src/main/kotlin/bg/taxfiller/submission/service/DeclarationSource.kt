package bg.taxfiller.submission.service

import bg.taxfiller.submission.client.FilingCaseNotFoundException
import bg.taxfiller.submission.client.FilingClient
import bg.taxfiller.submission.client.FilingConflictException
import bg.taxfiller.submission.client.FilingUnavailableException
import bg.taxfiller.submission.model.ChildrenDeclaration
import bg.taxfiller.submission.model.PartiesNeeded
import bg.taxfiller.submission.model.Preparation
import bg.taxfiller.submission.model.ReliefParties
import org.slf4j.LoggerFactory
import org.springframework.stereotype.Component

/**
 * The children data for the sheets of forms 2005 and 2006, asked of filing-service with the caller's own token at
 * download time. Asked only when the stored computation attaches one of the forms. When filing-service cannot answer,
 * the PDF is still made, with blank lines on the sheets: the return itself does not depend on these data. Likewise the
 * spouse and the repaired home's address for Appendix 10 ([reliefParties]), asked only when the return claims the
 * young-family or the home repair relief. Only ids are logged.
 */
@Component
class DeclarationSource(
    private val filing: FilingClient,
) {
    private val log = LoggerFactory.getLogger(DeclarationSource::class.java)

    fun forPreparation(
        preparation: Preparation,
        bearerToken: String,
    ): ChildrenDeclaration? {
        if (!needsDeclarations(preparation)) return null
        return try {
            filing.childrenDeclaration(preparation.caseId, bearerToken)
        } catch (_: FilingUnavailableException) {
            unavailable(preparation)
        } catch (_: FilingCaseNotFoundException) {
            unavailable(preparation)
        } catch (_: FilingConflictException) {
            unavailable(preparation)
        }
    }

    /** The Appendix 10 spouse and home address, or null when the return needs none or filing cannot answer (blank lines). */
    fun reliefParties(
        preparation: Preparation,
        bearerToken: String,
    ): ReliefParties? {
        if (!PartiesNeeded.of(preparation.snapshot["computation"]).any) return null
        return try {
            filing.reliefParties(preparation.caseId, bearerToken)
        } catch (_: FilingUnavailableException) {
            partiesUnavailable(preparation)
        } catch (_: FilingCaseNotFoundException) {
            partiesUnavailable(preparation)
        } catch (_: FilingConflictException) {
            partiesUnavailable(preparation)
        }
    }

    private fun partiesUnavailable(preparation: Preparation): ReliefParties? {
        log.warn("spouse and home data for preparation {} not available; Appendix 10 lines stay blank", preparation.id)
        return null
    }

    private fun unavailable(preparation: Preparation): ChildrenDeclaration? {
        log.warn("children data for preparation {} not available; the declaration sheets stay blank", preparation.id)
        return null
    }

    private fun needsDeclarations(preparation: Preparation): Boolean =
        preparation.snapshot["computation"]
            ?.get("attachments")
            ?.any { it.path("id").asText() in DECLARATION_FORMS } ?: false

    private companion object {
        val DECLARATION_FORMS = setOf("2005", "2006")
    }
}
