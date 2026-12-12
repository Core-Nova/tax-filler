package bg.taxfiller.identity.controller

import bg.taxfiller.identity.dto.ContactInviteDto
import bg.taxfiller.identity.dto.ContactInviteRequest
import bg.taxfiller.identity.dto.ContactJoinedDto
import bg.taxfiller.identity.dto.FirmInviteAcceptRequest
import bg.taxfiller.identity.mapper.FirmMapper
import bg.taxfiller.identity.service.ContactInvitationService
import bg.taxfiller.security.authz.Requires
import bg.taxfiller.security.authz.ResourceTypes
import jakarta.validation.Valid
import org.springframework.http.HttpStatus
import org.springframework.http.ResponseEntity
import org.springframework.security.core.annotation.AuthenticationPrincipal
import org.springframework.security.oauth2.jwt.Jwt
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RestController
import java.util.UUID

/** Invitations to a firm's client portal: practice-service asks with the member's token; the invited person accepts. */
@RestController
@RequestMapping("/contact-invites")
class ContactInvitationController(
    private val invitations: ContactInvitationService,
    private val mapper: FirmMapper,
) {
    @PostMapping
    @Requires("client.write", resource = ResourceTypes.ACTIVE_FIRM)
    fun invite(
        @AuthenticationPrincipal jwt: Jwt,
        @Valid @RequestBody body: ContactInviteRequest,
    ): ResponseEntity<ContactInviteDto> {
        val invitation = invitations.invite(mapper.caller(jwt), body.portalAccessId!!, body.email.trim())
        return ResponseEntity.status(HttpStatus.CREATED).body(mapper.toDto(invitation))
    }

    @PostMapping("/accept")
    @Requires("firm.join", resource = ResourceTypes.SELF)
    fun accept(
        @AuthenticationPrincipal jwt: Jwt,
        @Valid @RequestBody body: FirmInviteAcceptRequest,
    ): ResponseEntity<ContactJoinedDto> {
        val invitation = invitations.accept(UUID.fromString(jwt.subject), body.code)
        return ResponseEntity.status(HttpStatus.CREATED).body(mapper.joined(invitation))
    }
}
