package bg.taxfiller.identity.mapper

import bg.taxfiller.identity.dto.ClientClaimDto
import bg.taxfiller.identity.dto.ClientClaimRequest
import bg.taxfiller.identity.dto.ManagedClientCreateRequest
import bg.taxfiller.identity.dto.ManagedClientDto
import bg.taxfiller.identity.dto.ManagedClientsDto
import bg.taxfiller.identity.model.ClaimOutcome
import bg.taxfiller.identity.model.ClaimSignUp
import bg.taxfiller.identity.model.ConsentChannel
import bg.taxfiller.identity.model.ManagedClient
import bg.taxfiller.identity.model.NewManagedClient
import bg.taxfiller.identity.service.ManagedClientService
import bg.taxfiller.security.TokenClaims
import bg.taxfiller.security.authz.Subject
import bg.taxfiller.security.authz.Subjects
import bg.taxfiller.web.ForbiddenException
import bg.taxfiller.web.NotFoundException
import org.springframework.security.oauth2.jwt.Jwt
import org.springframework.stereotype.Component
import java.util.UUID

/** Managed clients and their claim (AC06) between DTOs and models. */
@Component
class ManagedClientMapper {
    /** The caller as the decision function reads them; a service token is no person and may not ask. */
    fun person(jwt: Jwt): Subject.Person =
        Subjects.of(TokenClaims.principal(jwt.claims)) as? Subject.Person ?: throw ForbiddenException("permission_missing")

    /** A client id from the path; a malformed one is the same 404 as an unknown one. */
    fun taxpayerId(raw: String): UUID =
        runCatching { UUID.fromString(raw) }.getOrNull() ?: throw NotFoundException(ManagedClientService.CLIENT_NOT_FOUND)

    fun toModel(body: ManagedClientCreateRequest): NewManagedClient = NewManagedClient(body.displayName.trim(), body.email?.trim())

    fun toModel(body: ClientClaimRequest): ClaimSignUp =
        ClaimSignUp(body.code.trim(), body.email.trim(), body.password, ConsentChannel.fromWire(body.channel))

    fun toDto(client: ManagedClient): ManagedClientDto =
        ManagedClientDto(
            taxpayerId = client.taxpayerId.toString(),
            workspaceId = client.workspaceId.toString(),
            displayName = client.displayName,
            status = client.status.code,
            invited = client.invited,
            createdAt = client.createdAt.toString(),
            archivedAt = client.archivedAt?.toString(),
            claimedAt = client.claimedAt?.toString(),
        )

    fun toDto(clients: List<ManagedClient>): ManagedClientsDto = ManagedClientsDto(clients.map(::toDto))

    fun toDto(outcome: ClaimOutcome): ClientClaimDto = ClientClaimDto("claimed", outcome.accountId.toString(), outcome.grantId?.toString())
}
