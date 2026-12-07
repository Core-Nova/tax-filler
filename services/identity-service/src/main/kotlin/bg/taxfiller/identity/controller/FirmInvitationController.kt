package bg.taxfiller.identity.controller

import bg.taxfiller.identity.dto.FirmInviteAcceptRequest
import bg.taxfiller.identity.dto.FirmInviteRequest
import bg.taxfiller.identity.dto.InviteData
import bg.taxfiller.identity.dto.MemberData
import bg.taxfiller.identity.dto.RecordEnvelope
import bg.taxfiller.identity.dto.RecordPage
import bg.taxfiller.identity.mapper.FirmMapper
import bg.taxfiller.identity.model.FirmCaller
import bg.taxfiller.identity.service.FirmInvitationService
import bg.taxfiller.identity.service.FirmJoinService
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
import java.time.Clock
import java.util.UUID

/** Invitations to join the caller's active firm (AX04): the partner sends, lists and cancels; the invited person accepts. */
@RestController
@RequestMapping("/invites")
class FirmInvitationController(
    private val invitations: FirmInvitationService,
    private val joins: FirmJoinService,
    private val mapper: FirmMapper,
    private val clock: Clock,
) {
    @PostMapping
    @Requires("firm.members.manage", resource = ResourceTypes.ACTIVE_FIRM)
    fun invite(
        @AuthenticationPrincipal jwt: Jwt,
        @Valid @RequestBody body: FirmInviteRequest,
    ): ResponseEntity<RecordEnvelope<InviteData>> {
        val invitation = invitations.invite(mapper.caller(jwt), body.email.trim(), body.roles.orEmpty().toSet())
        return ResponseEntity.status(HttpStatus.CREATED).body(mapper.invite(invitation, clock.instant()))
    }

    @GetMapping
    @Requires("firm.members.manage", resource = ResourceTypes.ACTIVE_FIRM)
    fun list(
        @AuthenticationPrincipal jwt: Jwt,
    ): RecordPage<InviteData> = mapper.invites(invitations.list(mapper.caller(jwt)), clock.instant())

    @DeleteMapping("/{id}")
    @Requires("firm.members.manage", resource = ResourceTypes.ACTIVE_FIRM)
    fun cancel(
        @AuthenticationPrincipal jwt: Jwt,
        @PathVariable id: String,
    ): ResponseEntity<Void> {
        invitations.cancel(mapper.caller(jwt), id)
        return ResponseEntity.noContent().build()
    }

    @PostMapping("/accept")
    @Requires("firm.join", resource = ResourceTypes.SELF)
    fun accept(
        @AuthenticationPrincipal jwt: Jwt,
        @Valid @RequestBody body: FirmInviteAcceptRequest,
    ): ResponseEntity<RecordEnvelope<MemberData>> {
        val userId = UUID.fromString(jwt.subject)
        val member = joins.accept(userId, body.code)
        // the new member's token does not carry the firm yet: actions follow the roles just given
        val caller = FirmCaller(userId, member.firmId, member.roles)
        return ResponseEntity.status(HttpStatus.CREATED).body(mapper.member(member, caller))
    }
}
