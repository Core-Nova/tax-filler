package bg.taxfiller.identity.controller

import bg.taxfiller.identity.dto.DeleteAccountRequest
import bg.taxfiller.identity.dto.DeleteAccountResponse
import bg.taxfiller.identity.dto.ErasureStatusDto
import bg.taxfiller.identity.dto.LinkStartDto
import bg.taxfiller.identity.mapper.AdminMapper
import bg.taxfiller.identity.mapper.ErasureMapper
import bg.taxfiller.identity.mapper.SignInMethodMapper
import bg.taxfiller.identity.model.ReauthStartRefusal
import bg.taxfiller.identity.service.AccountDeletionService
import bg.taxfiller.identity.service.AccountReauthenticationService
import bg.taxfiller.identity.service.ErasureStatusService
import bg.taxfiller.security.authz.Requires
import bg.taxfiller.security.authz.ResourceTypes
import bg.taxfiller.web.ConflictException
import bg.taxfiller.web.NotFoundException
import jakarta.validation.Valid
import org.springframework.http.CacheControl
import org.springframework.http.ResponseEntity
import org.springframework.security.core.annotation.AuthenticationPrincipal
import org.springframework.security.oauth2.jwt.Jwt
import org.springframework.web.bind.annotation.DeleteMapping
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RestController

/** Account deletion by its owner (with the proof of the person it needs), and the erasure status for support (M14). */
@RestController
class AccountDeletionController(
    private val deletion: AccountDeletionService,
    private val reauthentication: AccountReauthenticationService,
    private val status: ErasureStatusService,
    private val mapper: ErasureMapper,
    private val admin: AdminMapper,
) {
    @DeleteMapping("/users/me")
    @Requires("account.delete", resource = ResourceTypes.SELF)
    fun delete(
        @AuthenticationPrincipal jwt: Jwt,
        @Valid @RequestBody body: DeleteAccountRequest,
    ): ResponseEntity<DeleteAccountResponse> {
        val deletedAt = deletion.delete(mapper.requester(jwt), body.password)
        return ResponseEntity.accepted().body(DeleteAccountResponse("erasure_started", deletedAt))
    }

    /**
     * Starts the proof of the person for deleting an account without a password: the identity page to open (one-time ticket,
     * bound to this token's session). 409 `password_set` when the account has a password (it confirms with that), 409
     * `not_linked` without a Google link, 409 `session_required` for a token without a session, 404 while Google is off.
     */
    @PostMapping("/users/me/reauthentication")
    @Requires("account.delete", resource = ResourceTypes.SELF)
    fun startReauthentication(
        @AuthenticationPrincipal jwt: Jwt,
    ): ResponseEntity<LinkStartDto> {
        val requester = mapper.requester(jwt)
        val result = reauthentication.start(requester.userId, requester.sessionId)
        val start =
            result.start ?: throw when (result.refusal) {
                ReauthStartRefusal.PASSWORD_SET -> ConflictException("password_set", "Confirm with the password")
                ReauthStartRefusal.NOT_LINKED -> ConflictException("not_linked", "No Google account is linked")
                ReauthStartRefusal.NO_SESSION -> ConflictException("session_required", "A signed-in session is required")
                ReauthStartRefusal.NOT_FOUND -> NotFoundException("user_not_found")
                else -> NotFoundException()
            }
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(SignInMethodMapper.toDto(start))
    }

    @GetMapping("/users/{id}/erasure")
    @Requires("admin.users.read", resource = ResourceTypes.ACCOUNT)
    fun erasure(
        @AuthenticationPrincipal jwt: Jwt,
        @PathVariable id: String,
    ): ErasureStatusDto = mapper.toDto(status.status(admin.caller(jwt), admin.userId(id)))
}
