package bg.taxfiller.filing.controller

import bg.taxfiller.filing.dto.LinkCaseResponse
import bg.taxfiller.filing.dto.LinkDecisionRequest
import bg.taxfiller.filing.dto.LinkDecisionResponse
import bg.taxfiller.filing.mapper.ApprovalLinkMapper
import bg.taxfiller.filing.model.ApprovalLinkTokens
import bg.taxfiller.filing.model.LinkClaims
import bg.taxfiller.filing.service.ApprovalLinkCaseService
import bg.taxfiller.security.authz.DecidedInService
import bg.taxfiller.web.UnauthorizedException
import org.springframework.http.CacheControl
import org.springframework.http.ResponseEntity
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestHeader
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RestController

/**
 * A managed client's decision through a one-time approval link (AC07). These routes are public in the shared bearer filter
 * (`taxfiller.security.public-paths`) and take no bearer token: identity's approval token (its own audience) comes in
 * [TOKEN_HEADER] and is verified here ([ApprovalLinkTokens]: signature, issuer, audience, expiry); none or any other is 401. The case comes from the
 * token's binding, never from the URL, and the service checks it against the case ([ApprovalLinkCaseService]).
 */
@RestController
@RequestMapping("/approval-link")
class ApprovalLinkController(
    private val tokens: ApprovalLinkTokens,
    private val service: ApprovalLinkCaseService,
) {
    @GetMapping("/case")
    @DecidedInService(
        "case.read",
        reason = "the approval token of a link (its own audience) is verified and bound to the case in the service",
    )
    fun case(
        @RequestHeader(name = TOKEN_HEADER, required = false) approvalToken: String?,
    ): ResponseEntity<LinkCaseResponse> {
        val view = service.view(claimsOf(approvalToken))
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(ApprovalLinkMapper.toResponse(view))
    }

    @PostMapping("/decision")
    @DecidedInService(
        "filing.approve",
        reason = "the approval token of a link (its own audience) is verified and bound to the case in the service",
    )
    fun decide(
        @RequestHeader(name = TOKEN_HEADER, required = false) approvalToken: String?,
        @RequestBody body: LinkDecisionRequest,
    ): ResponseEntity<LinkDecisionResponse> {
        val claims = claimsOf(approvalToken)
        val decision = ApprovalLinkMapper.toModel(body)
        val case = service.decide(claims, decision)
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(ApprovalLinkMapper.toResponse(case, decision.kind))
    }

    private fun claimsOf(approvalToken: String?): LinkClaims =
        approvalToken?.trim()?.takeIf { it.isNotEmpty() }?.let(tokens::verify) ?: throw UnauthorizedException()

    companion object {
        /** The approval token travels in its own header: the shared filter would refuse it as a bearer token (audience). */
        const val TOKEN_HEADER = "X-Approval-Token"
    }
}
