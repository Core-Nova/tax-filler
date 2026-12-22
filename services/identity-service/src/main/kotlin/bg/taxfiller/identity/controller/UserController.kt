package bg.taxfiller.identity.controller

import bg.taxfiller.identity.dto.MeResponse
import bg.taxfiller.identity.dto.RegisterRequest
import bg.taxfiller.identity.dto.VerifyRequest
import bg.taxfiller.identity.mapper.SelfSignupMapper
import bg.taxfiller.identity.mapper.UserMapper
import bg.taxfiller.identity.model.ConsentChannel
import bg.taxfiller.identity.model.FeatureFlags
import bg.taxfiller.identity.service.UserService
import bg.taxfiller.identity.service.WeakPasswordException
import bg.taxfiller.security.authz.NoPermission
import bg.taxfiller.security.authz.Requires
import bg.taxfiller.security.authz.ResourceTypes
import bg.taxfiller.web.NotFoundException
import bg.taxfiller.web.ProblemException
import jakarta.servlet.http.HttpServletRequest
import jakarta.validation.Valid
import org.springframework.http.HttpStatus
import org.springframework.http.ResponseEntity
import org.springframework.security.core.annotation.AuthenticationPrincipal
import org.springframework.security.oauth2.jwt.Jwt
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RestController
import java.util.UUID

@RestController
class UserController(
    private val service: UserService,
    private val mapper: UserMapper,
    private val signups: SelfSignupMapper,
    private val flags: FeatureFlags,
) {
    /**
     * Always answers 202 with the same body, whether or not the address was already registered. AF56: with
     * `portal.self_signup` on, `origin`, `displayName` and `newsConsent` name the firm's page the sign-up came from; off,
     * they are ignored as unknown fields are, and sign-ups are limited per address and per client address (the BFF passes
     * the browser's in `X-Client-Ip`); over a limit the answer is this same 202.
     */
    @PostMapping("/users")
    @NoPermission("anonymous: registration creates an account and reads no stored data")
    fun register(
        @Valid @RequestBody body: RegisterRequest,
        http: HttpServletRequest,
    ): ResponseEntity<Map<String, String>> {
        if (body.acceptTerms == false) {
            throw ProblemException(HttpStatus.BAD_REQUEST, "terms_not_accepted", "Accept the terms to create an account")
        }
        val acceptedOn = if (body.acceptTerms == true) ConsentChannel.fromWire(body.channel) else null
        val origin =
            if (flags.enabled(FeatureFlags.SELF_SIGNUP)) signups.origin(body.origin, body.displayName, body.newsConsent) else null
        try {
            service.register(body.email, body.password, acceptedOn, origin, clientIp(http))
        } catch (_: WeakPasswordException) {
            throw ProblemException(HttpStatus.BAD_REQUEST, "weak_password", "Choose a longer or less common password")
        }
        return ResponseEntity.accepted().body(mapOf("status" to "verification_sent"))
    }

    @PostMapping("/users/verify")
    @NoPermission("anonymous: the e-mail link token is the proof")
    fun verify(
        @Valid @RequestBody body: VerifyRequest,
    ): ResponseEntity<Void> {
        if (!service.verifyEmail(body.token)) {
            throw ProblemException(HttpStatus.BAD_REQUEST, "invalid_or_expired_link", "This link is not valid any more")
        }
        return ResponseEntity.noContent().build()
    }

    @GetMapping("/users/me")
    @Requires("account.manage", resource = ResourceTypes.SELF)
    fun me(
        @AuthenticationPrincipal jwt: Jwt,
    ): MeResponse {
        val profile = service.profile(UUID.fromString(jwt.subject)) ?: throw NotFoundException("user_not_found")
        return mapper.toMe(profile)
    }

    /** The BFF passes the browser's address in `X-Client-Ip`; without it the caller's own address is used. */
    private fun clientIp(http: HttpServletRequest): String? =
        http.getHeader(CLIENT_IP_HEADER)?.trim()?.takeIf { it.isNotEmpty() && it.length <= MAX_IP_LENGTH } ?: http.remoteAddr

    private companion object {
        const val CLIENT_IP_HEADER = "X-Client-Ip"
        const val MAX_IP_LENGTH = 45
    }
}
