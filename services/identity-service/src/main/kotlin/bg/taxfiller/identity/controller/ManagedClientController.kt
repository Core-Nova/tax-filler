package bg.taxfiller.identity.controller

import bg.taxfiller.identity.dto.ManagedClientCreateRequest
import bg.taxfiller.identity.dto.ManagedClientDto
import bg.taxfiller.identity.dto.ManagedClientInviteRequest
import bg.taxfiller.identity.dto.ManagedClientsDto
import bg.taxfiller.identity.mapper.ManagedClientMapper
import bg.taxfiller.identity.mapper.WorkspaceMapper
import bg.taxfiller.identity.service.ManagedClientService
import bg.taxfiller.security.authz.DecidedInService
import jakarta.validation.Valid
import org.springframework.http.HttpStatus
import org.springframework.http.ResponseEntity
import org.springframework.security.core.annotation.AuthenticationPrincipal
import org.springframework.security.oauth2.jwt.Jwt
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RestController

/**
 * The managed clients of a workspace (AC06, flag `accountant.workspace_clients`). Decided in the service on the
 * workspace's record, with the caller's seat read from identity's own membership ([ManagedClientService]); no seat is
 * 404 `workspace_not_found`.
 */
@RestController
@RequestMapping("/workspaces/{id}/clients")
class ManagedClientController(
    private val service: ManagedClientService,
    private val mapper: ManagedClientMapper,
    private val workspaces: WorkspaceMapper,
) {
    @GetMapping
    @DecidedInService("workspace.read", reason = "the seat in the workspace comes from identity's membership, not from the token")
    fun list(
        @AuthenticationPrincipal jwt: Jwt,
        @PathVariable id: String,
    ): ManagedClientsDto = mapper.toDto(service.list(mapper.person(jwt), workspaces.workspaceId(id)))

    @PostMapping
    @DecidedInService("client.create", reason = "the seat in the workspace comes from identity's membership, not from the token")
    fun create(
        @AuthenticationPrincipal jwt: Jwt,
        @PathVariable id: String,
        @Valid @RequestBody body: ManagedClientCreateRequest,
    ): ResponseEntity<ManagedClientDto> {
        val client = service.create(mapper.person(jwt), workspaces.workspaceId(id), mapper.toModel(body))
        return ResponseEntity.status(HttpStatus.CREATED).body(mapper.toDto(client))
    }

    @PostMapping("/{taxpayerId}/archive")
    @DecidedInService("client.archive", reason = "the seat in the workspace comes from identity's membership, not from the token")
    fun archive(
        @AuthenticationPrincipal jwt: Jwt,
        @PathVariable id: String,
        @PathVariable taxpayerId: String,
    ): ManagedClientDto =
        mapper.toDto(service.setArchived(mapper.person(jwt), workspaces.workspaceId(id), mapper.taxpayerId(taxpayerId), true))

    @PostMapping("/{taxpayerId}/unarchive")
    @DecidedInService("client.archive", reason = "the seat in the workspace comes from identity's membership, not from the token")
    fun unarchive(
        @AuthenticationPrincipal jwt: Jwt,
        @PathVariable id: String,
        @PathVariable taxpayerId: String,
    ): ManagedClientDto =
        mapper.toDto(service.setArchived(mapper.person(jwt), workspaces.workspaceId(id), mapper.taxpayerId(taxpayerId), false))

    @PostMapping("/{taxpayerId}/invite")
    @DecidedInService("client.invite", reason = "the seat in the workspace comes from identity's membership, not from the token")
    fun invite(
        @AuthenticationPrincipal jwt: Jwt,
        @PathVariable id: String,
        @PathVariable taxpayerId: String,
        @Valid @RequestBody body: ManagedClientInviteRequest,
    ): ResponseEntity<ManagedClientDto> {
        val client = service.invite(mapper.person(jwt), workspaces.workspaceId(id), mapper.taxpayerId(taxpayerId), body.email)
        return ResponseEntity.status(HttpStatus.ACCEPTED).body(mapper.toDto(client))
    }
}
