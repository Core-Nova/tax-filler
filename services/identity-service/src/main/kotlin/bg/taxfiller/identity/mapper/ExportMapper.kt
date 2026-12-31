package bg.taxfiller.identity.mapper

import bg.taxfiller.identity.dto.AccountExportDto
import bg.taxfiller.identity.dto.ExportAcceptanceDto
import bg.taxfiller.identity.dto.ExportAccessGivenDto
import bg.taxfiller.identity.dto.ExportAccountDto
import bg.taxfiller.identity.dto.ExportAccountantProfileDto
import bg.taxfiller.identity.dto.ExportConsentDto
import bg.taxfiller.identity.dto.ExportLinkedAccountDto
import bg.taxfiller.identity.dto.ExportMfaDto
import bg.taxfiller.identity.dto.ExportPhoneDto
import bg.taxfiller.identity.dto.ExportSessionDto
import bg.taxfiller.identity.entity.AccountantProfileEntity
import bg.taxfiller.identity.model.AccountExport
import bg.taxfiller.identity.model.DelegationGrant
import org.springframework.stereotype.Component

/** Pure conversion of the export model to its public shape. */
@Component
class ExportMapper {
    fun toDto(export: AccountExport) =
        AccountExportDto(
            account =
                ExportAccountDto(
                    export.id,
                    export.email,
                    export.emailVerified,
                    export.status,
                    export.roles,
                    export.createdAt,
                    export.lastSignInAt,
                ),
            consents = export.consents.map { ExportConsentDto(it.purpose, it.version, it.decidedAt, it.decision, it.channel) },
            sessions = export.sessions.map { ExportSessionDto(it.device, it.createdAt, it.lastSeenAt) },
            mfa = ExportMfaDto(export.mfaEnrolled),
            phone = export.phone?.number?.let { ExportPhoneDto(it, export.phone.verifiedAt) },
            linkedAccounts = export.records.linkedAccounts.map { ExportLinkedAccountDto(it.provider, it.subject, it.linkedAt) },
            accountantProfile = export.records.accountantProfile?.let(::profile),
            accessGiven = export.records.accessGiven.map(::access),
            acceptances = export.records.acceptances.map { ExportAcceptanceDto(it.document, it.version, it.acceptedAt, it.firmId) },
        )

    /** Without who decided: that is a member of staff, not the person's data. */
    private fun profile(row: AccountantProfileEntity) =
        ExportAccountantProfileDto(
            row.status,
            row.displayName,
            row.registrationNumber,
            row.submittedAt,
            row.decidedAt,
            row.decisionReason,
        )

    private fun access(grant: DelegationGrant) =
        ExportAccessGivenDto(
            id = grant.id,
            granteeKind = grant.granteeKind.code,
            accountantUserId = grant.accountantUserId,
            firmId = grant.firmId,
            scopes = grant.terms.scopes.sorted(),
            taxYears = grant.terms.taxYears.sorted(),
            countries = grant.terms.countries.sorted(),
            createdAt = grant.createdAt,
            expiresAt = grant.terms.expiresAt,
            status = grant.status.code,
            revokedAt = grant.revokedAt,
        )
}
