package bg.taxfiller.identity

import bg.taxfiller.identity.model.AccountTier
import bg.taxfiller.identity.model.ConsentChannel
import bg.taxfiller.security.authz.NoPermission
import bg.taxfiller.security.authz.Requires
import bg.taxfiller.security.authz.ResourceTypes
import bg.taxfiller.web.NotFoundException
import bg.taxfiller.web.ProblemException
import jakarta.validation.Valid
import jakarta.validation.constraints.Email
import jakarta.validation.constraints.NotBlank
import jakarta.validation.constraints.Pattern
import jakarta.validation.constraints.Size
import org.springframework.http.HttpStatus
import org.springframework.http.ResponseEntity
import org.springframework.security.core.annotation.AuthenticationPrincipal
import org.springframework.security.oauth2.jwt.Jwt
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RestController
import java.util.UUID

data class RegisterRequest(
    @field:NotBlank @field:Email @field:Size(max = 254) val email: String,
    @field:NotBlank @field:Size(max = 128) val password: String,
    /** D15: the person ticked "I accept the terms and the privacy notice"; false is refused, absent is an older client. */
    val acceptTerms: Boolean? = null,
    /** D15: where the acceptance was given (`web` or `app`), set by the BFF from the client platform. */
    @field:Pattern(regexp = "web|app") val channel: String? = null,
)

data class VerifyRequest(
    @field:NotBlank @field:Size(max = 200) val token: String,
)

data class MeResponse(
    val id: UUID,
    val email: String,
    val emailVerified: Boolean,
    val roles: List<String>,
    /** The account tier (AC02): `personal` or `accountant`. */
    val tier: String,
)

@RestController
class UserController(
    private val service: UserService,
    private val users: UserRepository,
) {
    /** Always answers 202 with the same body, whether or not the address was already registered. */
    @PostMapping("/users")
    @NoPermission("anonymous: registration creates an account and reads no stored data")
    fun register(
        @Valid @RequestBody body: RegisterRequest,
    ): ResponseEntity<Map<String, String>> {
        if (body.acceptTerms == false) {
            throw ProblemException(HttpStatus.BAD_REQUEST, "terms_not_accepted", "Accept the terms to create an account")
        }
        val acceptedOn = if (body.acceptTerms == true) ConsentChannel.fromWire(body.channel) else null
        try {
            service.register(body.email, body.password, acceptedOn)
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
        val id = UUID.fromString(jwt.subject)
        val user = users.findById(id) ?: throw NotFoundException("user_not_found")
        val roles = users.roles(id).map { it.name }.sorted()
        return MeResponse(user.id, user.email, user.emailVerified, roles, AccountTier.of(users.tier(id)).code)
    }
}
