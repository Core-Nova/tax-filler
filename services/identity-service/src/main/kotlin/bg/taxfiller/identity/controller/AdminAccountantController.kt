package bg.taxfiller.identity.controller

import bg.taxfiller.identity.dto.AccountantDecisionRequest
import bg.taxfiller.identity.dto.AdminAccountantDto
import bg.taxfiller.identity.dto.AdminAccountantListDto
import bg.taxfiller.identity.mapper.AccountantMapper
import bg.taxfiller.identity.mapper.AdminMapper
import bg.taxfiller.identity.service.AccountantVerificationService
import bg.taxfiller.security.authz.Requires
import bg.taxfiller.security.authz.ResourceTypes
import jakarta.validation.Valid
import org.springframework.security.core.annotation.AuthenticationPrincipal
import org.springframework.security.oauth2.jwt.Jwt
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RequestParam
import org.springframework.web.bind.annotation.RestController

/**
 * Accountant verification by staff (N01). The queue is `admin.users.read` (support and admins); a decision changes the
 * account's roles, so it is `admin.users.roles` (admins), like `PUT /admin/users/{id}/roles`. The decision function
 * adds the second factor, the admin client and no `act`.
 */
@RestController
@RequestMapping("/admin/accountants")
class AdminAccountantController(
    private val service: AccountantVerificationService,
    private val admin: AdminMapper,
    private val mapper: AccountantMapper,
) {
    @GetMapping
    @Requires("admin.users.read")
    fun queue(
        @AuthenticationPrincipal jwt: Jwt,
        @RequestParam(required = false) status: String?,
    ): AdminAccountantListDto = AdminAccountantListDto(service.queue(admin.caller(jwt), mapper.status(status)).map(mapper::toDto))

    @PostMapping("/{userId}/approve")
    @Requires("admin.users.roles", resource = ResourceTypes.ACCOUNT, idParam = "userId")
    fun approve(
        @AuthenticationPrincipal jwt: Jwt,
        @PathVariable userId: String,
    ): AdminAccountantDto = mapper.toDto(service.approve(admin.caller(jwt), admin.userId(userId)))

    @PostMapping("/{userId}/reject")
    @Requires("admin.users.roles", resource = ResourceTypes.ACCOUNT, idParam = "userId")
    fun reject(
        @AuthenticationPrincipal jwt: Jwt,
        @PathVariable userId: String,
        @Valid @RequestBody body: AccountantDecisionRequest,
    ): AdminAccountantDto = mapper.toDto(service.reject(admin.caller(jwt), admin.userId(userId), mapper.reason(body.reason)))

    @PostMapping("/{userId}/suspend")
    @Requires("admin.users.roles", resource = ResourceTypes.ACCOUNT, idParam = "userId")
    fun suspend(
        @AuthenticationPrincipal jwt: Jwt,
        @PathVariable userId: String,
        @Valid @RequestBody body: AccountantDecisionRequest,
    ): AdminAccountantDto = mapper.toDto(service.suspend(admin.caller(jwt), admin.userId(userId), mapper.reason(body.reason)))
}
