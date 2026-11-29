package bg.taxfiller.identity.controller

import bg.taxfiller.identity.dto.DeleteAccountRequest
import bg.taxfiller.identity.dto.DeleteAccountResponse
import bg.taxfiller.identity.dto.ErasureStatusDto
import bg.taxfiller.identity.mapper.AdminMapper
import bg.taxfiller.identity.mapper.ErasureMapper
import bg.taxfiller.identity.service.AccountDeletionService
import bg.taxfiller.identity.service.ErasureStatusService
import bg.taxfiller.security.authz.Requires
import bg.taxfiller.security.authz.ResourceTypes
import jakarta.validation.Valid
import org.springframework.http.ResponseEntity
import org.springframework.security.core.annotation.AuthenticationPrincipal
import org.springframework.security.oauth2.jwt.Jwt
import org.springframework.web.bind.annotation.DeleteMapping
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RestController

/** Account deletion by its owner, and the erasure status for support (M14). */
@RestController
class AccountDeletionController(
    private val deletion: AccountDeletionService,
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
        val deletedAt = deletion.delete(mapper.requester(jwt), body.password.orEmpty())
        return ResponseEntity.accepted().body(DeleteAccountResponse("erasure_started", deletedAt))
    }

    @GetMapping("/users/{id}/erasure")
    @Requires("admin.users.read")
    fun erasure(
        @AuthenticationPrincipal jwt: Jwt,
        @PathVariable id: String,
    ): ErasureStatusDto = mapper.toDto(status.status(admin.caller(jwt), admin.userId(id)))
}
