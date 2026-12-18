package bg.taxfiller.identity.controller

import bg.taxfiller.identity.dto.EmailChangeConfirmRequest
import bg.taxfiller.identity.dto.EmailChangeRequest
import bg.taxfiller.identity.dto.EmailChangeRequestedDto
import bg.taxfiller.identity.dto.EndedSessionsDto
import bg.taxfiller.identity.dto.PasswordChangeRequest
import bg.taxfiller.identity.mapper.AdminMapper
import bg.taxfiller.identity.service.EmailChangeService
import bg.taxfiller.identity.service.PasswordChangeService
import bg.taxfiller.security.authz.Requires
import bg.taxfiller.security.authz.ResourceTypes
import jakarta.validation.Valid
import org.springframework.http.CacheControl
import org.springframework.http.ResponseEntity
import org.springframework.security.core.annotation.AuthenticationPrincipal
import org.springframework.security.oauth2.jwt.Jwt
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RestController

/**
 * Changing the password and the e-mail while signed in (G17a), by the owner in person. The password change and the e-mail
 * change request need a recent sign-in of the token's session (`sid`); the confirmation needs the link sent to the new
 * address. Both changes end every other session and answer their ids, so the BFF ends its sessions of them too.
 */
@RestController
class AccountChangeController(
    private val passwords: PasswordChangeService,
    private val emails: EmailChangeService,
    private val mapper: AdminMapper,
) {
    @PostMapping("/users/me/password")
    @Requires("account.manage", resource = ResourceTypes.SELF)
    fun changePassword(
        @AuthenticationPrincipal jwt: Jwt,
        @Valid @RequestBody body: PasswordChangeRequest,
    ): ResponseEntity<EndedSessionsDto> {
        val ended = passwords.change(mapper.self(jwt), jwt.getClaimAsString(SID), body.newPassword!!)
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(EndedSessionsDto(ended))
    }

    @PostMapping("/users/me/email-change")
    @Requires("account.manage", resource = ResourceTypes.SELF)
    fun requestEmailChange(
        @AuthenticationPrincipal jwt: Jwt,
        @Valid @RequestBody body: EmailChangeRequest,
    ): ResponseEntity<EmailChangeRequestedDto> {
        val until = emails.request(mapper.self(jwt), jwt.getClaimAsString(SID), body.email!!)
        return ResponseEntity.accepted().cacheControl(CacheControl.noStore()).body(EmailChangeRequestedDto(until))
    }

    @PostMapping("/users/me/email-change/confirm")
    @Requires("account.manage", resource = ResourceTypes.SELF)
    fun confirmEmailChange(
        @AuthenticationPrincipal jwt: Jwt,
        @Valid @RequestBody body: EmailChangeConfirmRequest,
    ): ResponseEntity<EndedSessionsDto> {
        val ended = emails.confirm(mapper.self(jwt), jwt.getClaimAsString(SID), body.token!!)
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(EndedSessionsDto(ended))
    }

    private companion object {
        const val SID = "sid"
    }
}
