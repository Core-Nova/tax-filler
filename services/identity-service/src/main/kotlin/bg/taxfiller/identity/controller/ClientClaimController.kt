package bg.taxfiller.identity.controller

import bg.taxfiller.identity.dto.ClientClaimDto
import bg.taxfiller.identity.dto.ClientClaimRequest
import bg.taxfiller.identity.mapper.ManagedClientMapper
import bg.taxfiller.identity.service.ClientClaimService
import bg.taxfiller.security.authz.NoPermission
import bg.taxfiller.web.ProblemException
import jakarta.validation.Valid
import org.springframework.http.HttpStatus
import org.springframework.http.ResponseEntity
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RestController

/**
 * The claim by sign-up (AC06, flag `accountant.workspace_clients`): a managed client creates their own account with the
 * link the workspace sent ([ClientClaimService]). Anonymous like registration: the one-time code is the proof.
 */
@RestController
@RequestMapping("/client-claims")
class ClientClaimController(
    private val service: ClientClaimService,
    private val mapper: ManagedClientMapper,
) {
    @PostMapping("/accept")
    @NoPermission("anonymous: the claim link's one-time code, sent to the client's address, is the proof")
    fun accept(
        @Valid @RequestBody body: ClientClaimRequest,
    ): ResponseEntity<ClientClaimDto> {
        if (body.acceptTerms != true) {
            throw ProblemException(HttpStatus.BAD_REQUEST, "terms_not_accepted", "Accept the terms to create an account")
        }
        return ResponseEntity.status(HttpStatus.CREATED).body(mapper.toDto(service.claim(mapper.toModel(body))))
    }
}
