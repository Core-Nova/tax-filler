package bg.taxfiller.identity.mapper

import bg.taxfiller.identity.dto.AccountTierDto
import bg.taxfiller.identity.dto.AccountantApplicationDto
import bg.taxfiller.identity.dto.AccountantProfileDto
import bg.taxfiller.identity.dto.AdminAccountantDto
import bg.taxfiller.identity.entity.AccountantProfileEntity
import bg.taxfiller.identity.model.AccountantApplication
import bg.taxfiller.identity.model.AccountantDecisionReason
import bg.taxfiller.identity.model.AccountantProfile
import bg.taxfiller.identity.model.AccountantQueueEntry
import bg.taxfiller.identity.model.AccountantStatus
import bg.taxfiller.identity.model.DowngradeBlock
import bg.taxfiller.identity.model.TierSummary
import bg.taxfiller.web.ProblemException
import org.springframework.http.HttpStatus
import org.springframework.stereotype.Component

/** Pure conversions for accountant profiles (N01): row, model and the public shapes. */
@Component
class AccountantMapper {
    fun toModel(entity: AccountantProfileEntity) =
        AccountantProfile(
            userId = entity.userId,
            application = AccountantApplication(entity.displayName, entity.registrationNumber),
            status = AccountantStatus.of(entity.status),
            submittedAt = entity.submittedAt,
            decidedBy = entity.decidedBy,
            decidedAt = entity.decidedAt,
            reason = entity.decisionReason?.let(AccountantDecisionReason::of),
        )

    fun toQueueEntry(entity: AccountantProfileEntity) = AccountantQueueEntry(toModel(entity), entity.email.orEmpty())

    /** Trims the typed values; an empty registration number counts as none. */
    fun toApplication(body: AccountantApplicationDto) =
        AccountantApplication(
            displayName = body.displayName.orEmpty().trim(),
            registrationNumber = body.registrationNumber?.trim()?.ifEmpty { null },
        )

    /** The status filter of the staff queue; an unknown one is a 400. */
    fun status(raw: String?): AccountantStatus =
        if (raw.isNullOrBlank()) {
            AccountantStatus.PENDING
        } else {
            AccountantStatus.parse(raw) ?: throw ProblemException(HttpStatus.BAD_REQUEST, "unknown_status", "Unknown status")
        }

    /** A reason staff may give on a reject or a suspend; anything else is a 400. */
    fun reason(raw: String?): AccountantDecisionReason =
        AccountantDecisionReason.staffChoice(raw.orEmpty())
            ?: throw ProblemException(HttpStatus.BAD_REQUEST, "unknown_reason", "Unknown reason")

    fun toDto(profile: AccountantProfile) =
        AccountantProfileDto(
            status = profile.status.code,
            displayName = profile.application.displayName,
            registrationNumber = profile.application.registrationNumber,
            submittedAt = profile.submittedAt.toString(),
            decidedAt = profile.decidedAt?.toString(),
            decisionReason = profile.reason?.code,
        )

    fun toDto(entry: AccountantQueueEntry): AdminAccountantDto {
        val profile = entry.profile
        return AdminAccountantDto(
            userId = profile.userId.toString(),
            email = entry.email,
            displayName = profile.application.displayName,
            registrationNumber = profile.application.registrationNumber,
            status = profile.status.code,
            submittedAt = profile.submittedAt.toString(),
            decidedBy = profile.decidedBy?.toString(),
            decidedAt = profile.decidedAt?.toString(),
            decisionReason = profile.reason?.code,
        )
    }

    /** A personal account shows no downgrade block: there is nothing to go back from. */
    fun toDto(summary: TierSummary) =
        AccountTierDto(
            tier = summary.tier.code,
            request = summary.request?.let { toDto(it) },
            canDowngrade = summary.downgradeBlock == null,
            downgradeBlockedBy = summary.downgradeBlock?.takeIf { it != DowngradeBlock.ALREADY_PERSONAL }?.code,
        )
}
