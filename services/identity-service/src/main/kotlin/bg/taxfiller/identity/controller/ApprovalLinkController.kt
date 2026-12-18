package bg.taxfiller.identity.controller

import bg.taxfiller.identity.dto.ApprovalCodeSentDto
import bg.taxfiller.identity.dto.ApprovalLinkCreateRequest
import bg.taxfiller.identity.dto.ApprovalLinkDto
import bg.taxfiller.identity.dto.ApprovalLinkStateDto
import bg.taxfiller.identity.dto.ApprovalLinkTokenRequest
import bg.taxfiller.identity.dto.ApprovalLinkVerifyRequest
import bg.taxfiller.identity.dto.ApprovalLinksDto
import bg.taxfiller.identity.dto.ApprovalTokenDto
import bg.taxfiller.identity.mapper.ApprovalLinkMapper
import bg.taxfiller.identity.mapper.ManagedClientMapper
import bg.taxfiller.identity.mapper.WorkspaceMapper
import bg.taxfiller.identity.service.ApprovalLinkService
import bg.taxfiller.identity.service.ApprovalLinkVerificationService
import bg.taxfiller.security.authz.DecidedInService
import bg.taxfiller.security.authz.NoPermission
import jakarta.validation.Valid
import org.springframework.http.CacheControl
import org.springframework.http.HttpStatus
import org.springframework.http.ResponseEntity
import org.springframework.security.core.annotation.AuthenticationPrincipal
import org.springframework.security.oauth2.jwt.Jwt
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RestController

/**
 * Client approval by one-time link (AC07, flag `accountant.client_approval_link`). The workspace routes are decided in
 * the service on the client's record ([ApprovalLinkService], like the AC06 invitation); the link routes are anonymous:
 * the link token (in the body, never in a URL here) and the mailed code are the proof ([ApprovalLinkVerificationService]).
 * Every answer is `no-store`.
 */
@RestController
class ApprovalLinkController(
    private val links: ApprovalLinkService,
    private val verification: ApprovalLinkVerificationService,
    private val mapper: ApprovalLinkMapper,
    private val clients: ManagedClientMapper,
    private val workspaces: WorkspaceMapper,
) {
    @PostMapping("/workspaces/{id}/clients/{taxpayerId}/approval-links")
    @DecidedInService("client.invite", reason = "the seat in the workspace comes from identity's membership, not from the token")
    fun issue(
        @AuthenticationPrincipal jwt: Jwt,
        @PathVariable id: String,
        @PathVariable taxpayerId: String,
        @Valid @RequestBody body: ApprovalLinkCreateRequest,
    ): ResponseEntity<ApprovalLinkDto> {
        val workspaceId = workspaces.workspaceId(id)
        val request = mapper.toModel(workspaceId, clients.taxpayerId(taxpayerId), body)
        val link = links.issue(clients.person(jwt), request)
        return ResponseEntity.status(HttpStatus.CREATED).cacheControl(CacheControl.noStore()).body(mapper.toDto(link))
    }

    @GetMapping("/workspaces/{id}/clients/{taxpayerId}/approval-links")
    @DecidedInService("workspace.read", reason = "the seat in the workspace comes from identity's membership, not from the token")
    fun list(
        @AuthenticationPrincipal jwt: Jwt,
        @PathVariable id: String,
        @PathVariable taxpayerId: String,
    ): ResponseEntity<ApprovalLinksDto> {
        val found = links.list(clients.person(jwt), workspaces.workspaceId(id), clients.taxpayerId(taxpayerId))
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(mapper.toDto(found))
    }

    @PostMapping("/approval-links/open")
    @NoPermission("anonymous: the link token mailed to the managed client's address is the proof; it reads only the link's state")
    fun open(
        @Valid @RequestBody body: ApprovalLinkTokenRequest,
    ): ResponseEntity<ApprovalLinkStateDto> =
        ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(mapper.toDto(verification.open(body.token.trim())))

    @PostMapping("/approval-links/code")
    @NoPermission("anonymous: the link token is the proof; the code goes only to the client's own address")
    fun code(
        @Valid @RequestBody body: ApprovalLinkTokenRequest,
    ): ResponseEntity<ApprovalCodeSentDto> {
        val sent = mapper.toDto(verification.sendCode(body.token.trim()))
        return ResponseEntity.status(HttpStatus.ACCEPTED).cacheControl(CacheControl.noStore()).body(sent)
    }

    @PostMapping("/approval-links/verify")
    @NoPermission("anonymous: the link token and the code mailed to the client's address are the two proofs")
    fun verify(
        @Valid @RequestBody body: ApprovalLinkVerifyRequest,
    ): ResponseEntity<ApprovalTokenDto> {
        val token = mapper.toDto(verification.verify(body.token.trim(), body.code))
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(token)
    }
}
