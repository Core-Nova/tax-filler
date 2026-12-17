package bg.taxfiller.identity.controller

import bg.taxfiller.identity.dto.WorkspaceDto
import bg.taxfiller.identity.dto.WorkspacesDto
import bg.taxfiller.identity.mapper.WorkspaceMapper
import bg.taxfiller.identity.service.WorkspaceService
import bg.taxfiller.security.authz.Requires
import bg.taxfiller.security.authz.ResourceTypes
import org.springframework.security.core.annotation.AuthenticationPrincipal
import org.springframework.security.oauth2.jwt.Jwt
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RestController
import java.util.UUID

/**
 * The signed-in person's workspaces (AC03): their own one and the firms they are an active member of. In person only,
 * like the firm list; one workspace answers only to its members (404 `workspace_not_found`). No switching here: the
 * active firm is chosen with `POST /v1/users/me/active-firm` (AX04), the switcher UI is AC10/AC11.
 */
@RestController
@RequestMapping("/workspaces")
class WorkspaceController(
    private val service: WorkspaceService,
    private val mapper: WorkspaceMapper,
) {
    @GetMapping
    @Requires("account.manage", resource = ResourceTypes.SELF)
    fun mine(
        @AuthenticationPrincipal jwt: Jwt,
    ): WorkspacesDto = mapper.toDto(service.mine(UUID.fromString(jwt.subject)))

    @GetMapping("/{id}")
    @Requires("account.manage", resource = ResourceTypes.SELF)
    fun one(
        @AuthenticationPrincipal jwt: Jwt,
        @PathVariable id: String,
    ): WorkspaceDto = mapper.toDto(service.find(UUID.fromString(jwt.subject), mapper.workspaceId(id)))
}
