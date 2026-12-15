package bg.taxfiller.identity.mapper

import bg.taxfiller.identity.dto.ErasureStatusDto
import bg.taxfiller.identity.dto.ServiceErasureDto
import bg.taxfiller.identity.model.DeletionRequester
import bg.taxfiller.identity.model.ErasureStatus
import org.springframework.security.oauth2.jwt.Jwt
import org.springframework.stereotype.Component
import java.util.UUID

/** Pure conversions for account deletion and the erasure status. */
@Component
class ErasureMapper {
    /** The token's subject; a token with an `act` claim is a delegate's, whatever else it says. */
    fun requester(jwt: Jwt): DeletionRequester =
        DeletionRequester(UUID.fromString(jwt.subject), jwt.hasClaim("act"), jwt.getClaimAsString("sid"))

    fun toDto(status: ErasureStatus) =
        ErasureStatusDto(
            userId = status.userId,
            deletedAt = status.deletedAt,
            complete = status.complete,
            services = status.services.map { ServiceErasureDto(it.service, it.confirmedAt) },
        )
}
