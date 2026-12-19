package bg.taxfiller.identity.mapper

import bg.taxfiller.identity.dto.AccountExportDto
import bg.taxfiller.identity.dto.ExportAccountDto
import bg.taxfiller.identity.dto.ExportConsentDto
import bg.taxfiller.identity.dto.ExportMfaDto
import bg.taxfiller.identity.dto.ExportPhoneDto
import bg.taxfiller.identity.dto.ExportSessionDto
import bg.taxfiller.identity.model.AccountExport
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
        )
}
