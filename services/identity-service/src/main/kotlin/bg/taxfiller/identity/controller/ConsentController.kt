package bg.taxfiller.identity.controller

import bg.taxfiller.identity.dto.ConsentDecisionRequest
import bg.taxfiller.identity.dto.ConsentsDto
import bg.taxfiller.identity.mapper.AdminMapper
import bg.taxfiller.identity.mapper.ConsentMapper
import bg.taxfiller.identity.model.ConsentChannel
import bg.taxfiller.identity.model.ConsentDecision
import bg.taxfiller.identity.model.ConsentOverview
import bg.taxfiller.identity.model.ConsentRefusal
import bg.taxfiller.identity.model.ConsentRefusedException
import bg.taxfiller.identity.service.ConsentRequest
import bg.taxfiller.identity.service.ConsentService
import bg.taxfiller.security.authz.Requires
import bg.taxfiller.security.authz.ResourceTypes
import bg.taxfiller.web.NotFoundException
import bg.taxfiller.web.ProblemException
import jakarta.validation.Valid
import org.springframework.http.HttpStatus
import org.springframework.security.core.annotation.AuthenticationPrincipal
import org.springframework.security.oauth2.jwt.Jwt
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RestController

/** The owner's consents (D15): read them, give or withdraw one. The owner in person only, like the other `/users/me` routes. */
@RestController
@RequestMapping("/users/me/consents")
class ConsentController(
    private val service: ConsentService,
    private val admin: AdminMapper,
) {
    @GetMapping
    @Requires("account.manage", resource = ResourceTypes.SELF)
    fun list(
        @AuthenticationPrincipal jwt: Jwt,
    ): ConsentsDto = answer { service.overview(admin.self(jwt)) }

    @PostMapping
    @Requires("account.manage", resource = ResourceTypes.SELF)
    fun decide(
        @AuthenticationPrincipal jwt: Jwt,
        @Valid @RequestBody body: ConsentDecisionRequest,
    ): ConsentsDto {
        val request =
            ConsentRequest(
                purpose = body.purpose,
                version = body.version,
                decision = ConsentDecision.fromWire(body.decision) ?: throw invalidDecision(),
                channel = ConsentChannel.fromWire(body.channel),
            )
        return answer { service.decide(admin.self(jwt), request) }
    }

    private fun answer(block: () -> ConsentOverview): ConsentsDto =
        try {
            ConsentMapper.toDto(block())
        } catch (e: ConsentRefusedException) {
            throw problem(e.reason)
        }

    private fun invalidDecision() = ProblemException(HttpStatus.BAD_REQUEST, "validation_failed", "Unknown decision")

    private fun problem(reason: ConsentRefusal): RuntimeException =
        when (reason) {
            ConsentRefusal.UNKNOWN_PURPOSE -> ProblemException(HttpStatus.BAD_REQUEST, "unknown_purpose", "Unknown consent purpose")
            ConsentRefusal.OUTDATED_VERSION ->
                ProblemException(HttpStatus.CONFLICT, "outdated_version", "This is not the version in force")
            ConsentRefusal.WITHDRAWAL_NOT_ALLOWED ->
                ProblemException(HttpStatus.CONFLICT, "withdrawal_not_allowed", "This consent cannot be withdrawn")
            ConsentRefusal.USER_NOT_FOUND -> NotFoundException("user_not_found")
        }
}
