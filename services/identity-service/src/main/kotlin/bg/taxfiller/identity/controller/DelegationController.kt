package bg.taxfiller.identity.controller

import bg.taxfiller.identity.dto.FirmClientGrantCreateRequest
import bg.taxfiller.identity.dto.GrantDto
import bg.taxfiller.identity.dto.InvitationAcceptRequest
import bg.taxfiller.identity.dto.InvitationCreateRequest
import bg.taxfiller.identity.dto.InvitationDto
import bg.taxfiller.identity.dto.MyDelegationsDto
import bg.taxfiller.identity.mapper.DelegationMapper
import bg.taxfiller.identity.service.DelegationAcceptanceService
import bg.taxfiller.identity.service.DelegationGrantService
import bg.taxfiller.identity.service.DelegationInvitationService
import bg.taxfiller.identity.service.FirmClientGrantService
import bg.taxfiller.security.authz.DecidedInService
import bg.taxfiller.security.authz.Requires
import bg.taxfiller.security.authz.ResourceTypes
import jakarta.validation.Valid
import org.springframework.http.HttpStatus
import org.springframework.http.ResponseEntity
import org.springframework.security.core.annotation.AuthenticationPrincipal
import org.springframework.security.oauth2.jwt.Jwt
import org.springframework.web.bind.annotation.DeleteMapping
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RestController
import java.util.UUID

/**
 * Delegation (PV10): a client invites an accountant and ends grants; the accountant accepts an invitation; both list
 * theirs. The token exchange that uses a grant is at the token endpoint (`DelegationExchangeProvider`).
 */
@RestController
@RequestMapping("/delegations")
class DelegationController(
    private val invitations: DelegationInvitationService,
    private val acceptance: DelegationAcceptanceService,
    private val grants: DelegationGrantService,
    private val firmClientGrants: FirmClientGrantService,
    private val mapper: DelegationMapper,
) {
    @PostMapping("/invitations")
    @Requires("grant.create", resource = ResourceTypes.SELF)
    fun invite(
        @AuthenticationPrincipal jwt: Jwt,
        @Valid @RequestBody body: InvitationCreateRequest,
    ): ResponseEntity<InvitationDto> {
        val invitation = invitations.invite(mapper.self(jwt), mapper.toModel(body))
        return ResponseEntity.status(HttpStatus.CREATED).body(mapper.toDto(invitation))
    }

    @DeleteMapping("/invitations/{id}")
    @Requires("grant.create", resource = "invitation")
    fun cancel(
        @PathVariable id: String,
    ): ResponseEntity<Void> {
        invitations.cancel(UUID.fromString(id))
        return ResponseEntity.noContent().build()
    }

    /**
     * AF57 (flag `portal.questionnaire`; off: 404): a portal contact, in person, gives the firm she is a contact of a grant
     * for her return. 201 with the new grant, or 200 with the live one that already covers it.
     */
    @PostMapping("/firm")
    @Requires("grant.create", resource = ResourceTypes.SELF)
    fun giveFirm(
        @AuthenticationPrincipal jwt: Jwt,
        @Valid @RequestBody body: FirmClientGrantCreateRequest,
    ): ResponseEntity<GrantDto> {
        val outcome = firmClientGrants.give(mapper.self(jwt), mapper.toModel(body))
        val status = if (outcome.created) HttpStatus.CREATED else HttpStatus.OK
        return ResponseEntity.status(status).body(mapper.toDto(outcome.grant))
    }

    @PostMapping("/invitations/accept")
    @Requires("grant.accept", resource = ResourceTypes.SELF)
    fun accept(
        @AuthenticationPrincipal jwt: Jwt,
        @Valid @RequestBody body: InvitationAcceptRequest,
    ): ResponseEntity<GrantDto> {
        val grant = acceptance.accept(mapper.self(jwt), body.code, body.forFirm == true)
        return ResponseEntity.status(HttpStatus.CREATED).body(mapper.toDto(grant))
    }

    @GetMapping
    @Requires("grant.read.own", resource = ResourceTypes.SELF)
    fun mine(
        @AuthenticationPrincipal jwt: Jwt,
    ): MyDelegationsDto = mapper.toDto(grants.mine(mapper.self(jwt)))

    @DeleteMapping("/{id}")
    @DecidedInService(
        "grant.revoke",
        reason = "the grant is the client's, but the accountant holding it may end it too: decided per record in the service",
    )
    fun revoke(
        @AuthenticationPrincipal jwt: Jwt,
        @PathVariable id: String,
    ): ResponseEntity<Void> {
        grants.revoke(mapper.person(jwt), id)
        return ResponseEntity.noContent().build()
    }
}
