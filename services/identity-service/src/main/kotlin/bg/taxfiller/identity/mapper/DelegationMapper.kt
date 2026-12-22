package bg.taxfiller.identity.mapper

import bg.taxfiller.identity.dto.AuthzCheckResponse
import bg.taxfiller.identity.dto.FirmClientGrantCreateRequest
import bg.taxfiller.identity.dto.GrantDto
import bg.taxfiller.identity.dto.InvitationCreateRequest
import bg.taxfiller.identity.dto.InvitationDto
import bg.taxfiller.identity.dto.MyDelegationsDto
import bg.taxfiller.identity.model.DelegationGrant
import bg.taxfiller.identity.model.DelegationInvitation
import bg.taxfiller.identity.model.FirmClientGrantRequest
import bg.taxfiller.identity.model.InvitationRequest
import bg.taxfiller.identity.model.MyDelegations
import bg.taxfiller.security.TokenClaims
import bg.taxfiller.security.authz.Decision
import bg.taxfiller.security.authz.Subject
import bg.taxfiller.security.authz.Subjects
import bg.taxfiller.web.ForbiddenException
import org.springframework.security.oauth2.jwt.Jwt
import org.springframework.stereotype.Component
import java.util.UUID

/** Pure conversions for delegation: token to caller, request to model, model to response. */
@Component
class DelegationMapper {
    /** The caller as the decision function sees it; a service token is refused (these are a person's endpoints). */
    fun person(jwt: Jwt): Subject.Person = subject(jwt) as? Subject.Person ?: throw ForbiddenException("permission_missing")

    fun subject(jwt: Jwt): Subject = Subjects.of(TokenClaims.principal(jwt.claims))

    /** The token's own account id; `@Requires(resource = SELF)` already refused delegated tokens where it matters. */
    fun self(jwt: Jwt): UUID = UUID.fromString(jwt.subject)

    fun toModel(body: InvitationCreateRequest): InvitationRequest =
        InvitationRequest(
            email = body.email.trim(),
            scopes = body.scopes.orEmpty().toSet(),
            taxYears = body.taxYears.orEmpty().toSet(),
            countries = body.countries.orEmpty().toSet(),
            lastDay = body.lastDay!!,
        )

    fun toModel(body: FirmClientGrantCreateRequest): FirmClientGrantRequest =
        FirmClientGrantRequest(
            firmId = body.firmId!!,
            taxYear = body.taxYear!!,
            country = body.country!!.uppercase(),
            scopes = body.scopes.orEmpty().toSet(),
            lastDay = body.lastDay,
        )

    fun toDto(invitation: DelegationInvitation): InvitationDto =
        InvitationDto(
            id = invitation.id.toString(),
            status = invitation.status.code,
            scopes = invitation.terms.scopes.sorted(),
            taxYears = invitation.terms.taxYears.sorted(),
            countries = invitation.terms.countries.sorted(),
            grantExpiresAt = invitation.terms.expiresAt,
            expiresAt = invitation.expiresAt,
            createdAt = invitation.createdAt,
        )

    fun toDto(grant: DelegationGrant): GrantDto =
        GrantDto(
            id = grant.id.toString(),
            clientUserId = grant.clientUserId.toString(),
            accountantUserId = grant.accountantUserId.toString(),
            scopes = grant.terms.scopes.sorted(),
            taxYears = grant.terms.taxYears.sorted(),
            countries = grant.terms.countries.sorted(),
            expiresAt = grant.terms.expiresAt,
            status = grant.status.code,
            createdAt = grant.createdAt,
            revokedAt = grant.revokedAt,
            granteeKind = grant.granteeKind.code,
            firmId = grant.firmId?.toString(),
        )

    fun toDto(mine: MyDelegations): MyDelegationsDto =
        MyDelegationsDto(mine.given.map { toDto(it) }, mine.held.map { toDto(it) }, mine.openInvitations.map { toDto(it) })

    fun toDto(decision: Decision): AuthzCheckResponse =
        when (decision) {
            is Decision.Allow ->
                AuthzCheckResponse(
                    decision = "allow",
                    relationship = decision.relationship.key,
                    bundle = decision.bundle,
                    needsSecondApprover = decision.needsSecondApprover,
                )
            is Decision.Deny -> AuthzCheckResponse(decision = "deny", reason = decision.reason.code)
        }
}
