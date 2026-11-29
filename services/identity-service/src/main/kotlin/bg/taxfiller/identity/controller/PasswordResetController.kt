package bg.taxfiller.identity.controller

import bg.taxfiller.identity.dto.PasswordResetAccepted
import bg.taxfiller.identity.dto.PasswordResetConfirmRequest
import bg.taxfiller.identity.dto.PasswordResetRequest
import bg.taxfiller.identity.service.PasswordResetService
import bg.taxfiller.identity.service.WeakPasswordForReset
import bg.taxfiller.security.authz.NoPermission
import bg.taxfiller.web.ProblemException
import jakarta.servlet.http.HttpServletRequest
import jakarta.validation.Valid
import org.springframework.http.HttpStatus
import org.springframework.http.ResponseEntity
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RestController

/** Public password-reset endpoints (D12), called by the BFF. No token, exempt from CSRF; see the service for the rules. */
@RestController
@RequestMapping("/password-reset")
class PasswordResetController(
    private val service: PasswordResetService,
) {
    /** Always 202 with the same body, whether or not the address has an account and whether or not a limit was hit. */
    @PostMapping("/requests")
    @NoPermission("anonymous: always answers the same, whether the e-mail exists or not")
    fun request(
        @Valid @RequestBody body: PasswordResetRequest,
        http: HttpServletRequest,
    ): ResponseEntity<PasswordResetAccepted> {
        service.request(body.email, clientIp(http))
        return ResponseEntity.accepted().body(PasswordResetAccepted())
    }

    @PostMapping("/confirm")
    @NoPermission("anonymous: the reset link token is the proof")
    fun confirm(
        @Valid @RequestBody body: PasswordResetConfirmRequest,
    ): ResponseEntity<Void> {
        try {
            service.confirm(body.token, body.newPassword)
        } catch (_: WeakPasswordForReset) {
            throw ProblemException(HttpStatus.BAD_REQUEST, "weak_password", "Choose a longer or less common password")
        }
        return ResponseEntity.noContent().build()
    }

    /** The BFF passes the browser's address in `X-Client-Ip`; without it the caller's own address is used. */
    private fun clientIp(http: HttpServletRequest): String? =
        http.getHeader(CLIENT_IP_HEADER)?.trim()?.takeIf { it.isNotEmpty() && it.length <= MAX_IP_LENGTH } ?: http.remoteAddr

    private companion object {
        const val CLIENT_IP_HEADER = "X-Client-Ip"
        const val MAX_IP_LENGTH = 45
    }
}
