package bg.taxfiller.identity.mapper

import bg.taxfiller.identity.dto.AcceptedDocumentDto
import bg.taxfiller.identity.dto.LegalAcceptanceDto
import bg.taxfiller.identity.dto.LegalAcceptancesDto
import bg.taxfiller.identity.model.AcceptanceStatus
import bg.taxfiller.identity.model.AcceptedDocument

/** Acceptances of the accountant documents between their wire and model shapes (V46). */
object LegalAcceptanceMapper {
    /** A body without the list accepted nothing; the service says what is missing. */
    fun toModel(accepted: List<AcceptedDocumentDto>?): List<AcceptedDocument> =
        accepted.orEmpty().map { AcceptedDocument(it.document, it.version) }

    fun toDto(statuses: List<AcceptanceStatus>) = LegalAcceptancesDto(statuses.any { it.requiresAcceptance }, statuses.map(::one))

    private fun one(status: AcceptanceStatus) =
        LegalAcceptanceDto(
            document = status.document.key,
            currentVersion = status.document.version,
            effectiveDate = status.document.effective,
            appliesOn = status.appliesOn,
            material = status.document.material,
            changes = status.document.changes,
            acceptedVersion = status.latest?.version,
            acceptedAt = status.latest?.acceptedAt,
            acceptedBy = status.latest?.acceptedBy?.toString(),
            requiresAcceptance = status.requiresAcceptance,
        )
}
