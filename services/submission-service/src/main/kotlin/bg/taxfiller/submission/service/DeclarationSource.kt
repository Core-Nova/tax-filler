package bg.taxfiller.submission.service

import bg.taxfiller.jurisdiction.DetailSources
import bg.taxfiller.submission.client.FilingCaseNotFoundException
import bg.taxfiller.submission.client.FilingClient
import bg.taxfiller.submission.client.FilingConflictException
import bg.taxfiller.submission.client.FilingUnavailableException
import bg.taxfiller.submission.model.Preparation
import org.slf4j.LoggerFactory
import org.springframework.stereotype.Component
import java.util.UUID

/**
 * The personal details a printout needs beyond the snapshot, asked of filing-service with the caller's own token at
 * download time: only the sources the jurisdiction's printer names (`DetailSources`: the children for declarations, the
 * case details for a spouse or an address). When filing-service cannot answer, the source is left out and the PDF is
 * still made with blank lines: the return itself does not depend on these data. Nothing is stored; only ids are logged.
 */
@Component
class DeclarationSource(
    private val filing: FilingClient,
) {
    private val log = LoggerFactory.getLogger(DeclarationSource::class.java)

    /** The answers by source name; a source filing could not answer, or that this service cannot read, is absent. */
    fun details(
        preparation: Preparation,
        bearerToken: String,
        sources: Set<String>,
    ): Map<String, Map<String, Any?>> =
        sources
            .sorted()
            .mapNotNull { source -> read(source, preparation, bearerToken)?.let { source to it } }
            .toMap()

    private fun read(
        source: String,
        preparation: Preparation,
        bearerToken: String,
    ): Map<String, Any?>? =
        try {
            fetch(source, preparation.caseId, bearerToken)
        } catch (_: FilingUnavailableException) {
            unavailable(source, preparation)
        } catch (_: FilingCaseNotFoundException) {
            unavailable(source, preparation)
        } catch (_: FilingConflictException) {
            unavailable(source, preparation)
        }

    private fun fetch(
        source: String,
        caseId: UUID,
        bearerToken: String,
    ): Map<String, Any?>? =
        when (source) {
            DetailSources.CHILDREN -> filing.childrenDetails(caseId, bearerToken)
            DetailSources.CASE_DETAILS -> filing.caseDetails(caseId, bearerToken)
            else -> {
                log.warn("the printer asked for details source {}, which this service cannot read", source)
                null
            }
        }

    private fun unavailable(
        source: String,
        preparation: Preparation,
    ): Map<String, Any?>? {
        log.warn("details {} for preparation {} not available; their lines stay blank", source, preparation.id)
        return null
    }
}
