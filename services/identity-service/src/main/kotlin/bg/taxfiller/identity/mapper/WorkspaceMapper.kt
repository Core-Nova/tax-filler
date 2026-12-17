package bg.taxfiller.identity.mapper

import bg.taxfiller.identity.dto.WorkspaceDto
import bg.taxfiller.identity.dto.WorkspacesDto
import bg.taxfiller.identity.model.MyWorkspace
import bg.taxfiller.identity.service.WorkspaceService
import bg.taxfiller.web.NotFoundException
import org.springframework.stereotype.Component
import java.util.UUID

/** Workspaces (AC03) to their DTOs; a path id that is not a UUID is the same 404 as an unknown workspace. */
@Component
class WorkspaceMapper {
    fun workspaceId(raw: String): UUID =
        runCatching { UUID.fromString(raw) }.getOrNull() ?: throw NotFoundException(WorkspaceService.WORKSPACE_NOT_FOUND)

    fun toDto(workspace: MyWorkspace): WorkspaceDto =
        WorkspaceDto(
            id = workspace.id.toString(),
            kind = workspace.kind.code,
            name = workspace.name,
            roles = workspace.roles.sorted(),
            createdAt = workspace.createdAt.toString(),
            active = workspace.active,
        )

    fun toDto(workspaces: List<MyWorkspace>): WorkspacesDto = WorkspacesDto(workspaces.map(::toDto))
}
