package bg.taxfiller.identity.mapper

import bg.taxfiller.identity.dto.ConsentHistoryDto
import bg.taxfiller.identity.dto.ConsentPurposeDto
import bg.taxfiller.identity.dto.ConsentsDto
import bg.taxfiller.identity.entity.ConsentRecordEntity
import bg.taxfiller.identity.model.ConsentOverview
import bg.taxfiller.identity.model.ConsentStatus

/** Consent state to its response shape (D15). */
object ConsentMapper {
    fun toDto(overview: ConsentOverview): ConsentsDto =
        ConsentsDto(
            requiresAcceptance = overview.requiresAcceptance,
            purposes = overview.purposes.map { purpose(it) },
            history = overview.history.map { history(it) },
        )

    fun history(record: ConsentRecordEntity): ConsentHistoryDto =
        ConsentHistoryDto(record.purpose, record.version, record.decision, record.channel, record.decidedAt)

    private fun purpose(status: ConsentStatus): ConsentPurposeDto =
        ConsentPurposeDto(
            purpose = status.purpose.key,
            currentVersion = status.purpose.currentVersion,
            required = status.purpose.required,
            withdrawable = status.purpose.withdrawable,
            status = status.latest?.decision ?: NONE,
            version = status.latest?.version,
            decidedAt = status.latest?.decidedAt,
            channel = status.latest?.channel,
            requiresAcceptance = status.requiresAcceptance,
            document = status.purpose.document?.key,
            effectiveDate = status.purpose.document?.effective,
            material = status.purpose.document?.material ?: true,
            changes =
                status.purpose.document
                    ?.changes
                    .orEmpty(),
            appliesOn = status.appliesOn,
        )

    private const val NONE = "none"
}
