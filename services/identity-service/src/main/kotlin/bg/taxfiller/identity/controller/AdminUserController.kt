package bg.taxfiller.identity.controller

import bg.taxfiller.identity.dto.AdminUserDto
import bg.taxfiller.identity.dto.AdminUserListDto
import bg.taxfiller.identity.dto.SessionListDto
import bg.taxfiller.identity.dto.SetRolesRequest
import bg.taxfiller.identity.mapper.AdminMapper
import bg.taxfiller.identity.service.AdminUserService
import bg.taxfiller.security.authz.Requires
import bg.taxfiller.security.authz.ResourceTypes
import bg.taxfiller.web.ProblemException
import jakarta.validation.Valid
import org.springframework.http.HttpStatus
import org.springframework.http.ResponseEntity
import org.springframework.security.core.annotation.AuthenticationPrincipal
import org.springframework.security.oauth2.jwt.Jwt
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.PutMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RequestParam
import org.springframework.web.bind.annotation.RestController

/**
 * Admin API for accounts (X10). Each endpoint declares its staff permission (`admin.users.read`; roles:
 * `admin.users.roles`); the shared decision function refuses other roles, a session without a second factor and any
 * token with `act`. The service adds the rule on the target (support never acts on an admin).
 */
@RestController
@RequestMapping("/admin/users")
class AdminUserController(
    private val service: AdminUserService,
    private val mapper: AdminMapper,
) {
    @GetMapping
    @Requires("admin.users.read")
    fun find(
        @AuthenticationPrincipal jwt: Jwt,
        @RequestParam(required = false) email: String?,
    ): AdminUserListDto {
        if (email.isNullOrBlank()) throw ProblemException(HttpStatus.BAD_REQUEST, "email_required", "Give the exact email address")
        return AdminUserListDto(service.find(mapper.caller(jwt), email).map(mapper::toDto))
    }

    @PostMapping("/{id}/lock")
    @Requires("admin.users.read", resource = ResourceTypes.ACCOUNT)
    fun lock(
        @AuthenticationPrincipal jwt: Jwt,
        @PathVariable id: String,
    ): ResponseEntity<Void> {
        service.lock(mapper.caller(jwt), mapper.userId(id))
        return ResponseEntity.noContent().build()
    }

    @PostMapping("/{id}/unlock")
    @Requires("admin.users.read", resource = ResourceTypes.ACCOUNT)
    fun unlock(
        @AuthenticationPrincipal jwt: Jwt,
        @PathVariable id: String,
    ): ResponseEntity<Void> {
        service.unlock(mapper.caller(jwt), mapper.userId(id))
        return ResponseEntity.noContent().build()
    }

    @PostMapping("/{id}/resend-verification")
    @Requires("admin.users.read", resource = ResourceTypes.ACCOUNT)
    fun resendVerification(
        @AuthenticationPrincipal jwt: Jwt,
        @PathVariable id: String,
    ): ResponseEntity<Void> {
        service.resendVerification(mapper.caller(jwt), mapper.userId(id))
        return ResponseEntity.noContent().build()
    }

    @PostMapping("/{id}/sign-out-everywhere")
    @Requires("admin.users.read", resource = ResourceTypes.ACCOUNT)
    fun signOutEverywhere(
        @AuthenticationPrincipal jwt: Jwt,
        @PathVariable id: String,
    ): ResponseEntity<Void> {
        service.signOutEverywhere(mapper.caller(jwt), mapper.userId(id))
        return ResponseEntity.noContent().build()
    }

    @PutMapping("/{id}/roles")
    @Requires("admin.users.roles", resource = ResourceTypes.ACCOUNT)
    fun setRoles(
        @AuthenticationPrincipal jwt: Jwt,
        @PathVariable id: String,
        @Valid @RequestBody body: SetRolesRequest,
    ): AdminUserDto {
        val roles = mapper.parseRoles(body.roles.orEmpty())
        return mapper.toDto(service.setRoles(mapper.caller(jwt), mapper.userId(id), roles))
    }

    @GetMapping("/{id}/sessions")
    @Requires("admin.users.read", resource = ResourceTypes.ACCOUNT)
    fun sessions(
        @AuthenticationPrincipal jwt: Jwt,
        @PathVariable id: String,
    ): SessionListDto = SessionListDto(service.sessionsOf(mapper.caller(jwt), mapper.userId(id)).map(mapper::toDto))
}
