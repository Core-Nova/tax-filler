package bg.taxfiller.identity.mapper

import bg.taxfiller.identity.dto.TaxpayerDto
import bg.taxfiller.identity.model.Taxpayer
import org.springframework.stereotype.Component

/** Taxpayers (AC01) to their DTO. */
@Component
class TaxpayerMapper {
    fun toDto(taxpayer: Taxpayer): TaxpayerDto =
        TaxpayerDto(
            id = taxpayer.id.toString(),
            kind = taxpayer.kind.code,
            ownerUserId = taxpayer.ownerUserId?.toString(),
            workspaceId = taxpayer.workspaceId?.toString(),
            claimedBy = taxpayer.claimedBy?.toString(),
            createdAt = taxpayer.createdAt.toString(),
            archivedAt = taxpayer.archivedAt?.toString(),
        )
}
