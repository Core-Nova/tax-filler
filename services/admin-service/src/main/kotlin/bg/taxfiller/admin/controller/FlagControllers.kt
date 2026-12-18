package bg.taxfiller.admin.controller

import bg.taxfiller.admin.dto.AdminFlagListDto
import bg.taxfiller.admin.dto.EvaluationDto
import bg.taxfiller.admin.dto.FlagChangeDto
import bg.taxfiller.admin.dto.FlagSnapshotDto
import bg.taxfiller.admin.dto.UpdateFlagRequest
import bg.taxfiller.admin.mapper.FlagDtoMapper
import bg.taxfiller.admin.service.FlagAdminService
import bg.taxfiller.admin.service.FlagSnapshotService
import bg.taxfiller.flags.model.EvalContext
import bg.taxfiller.security.Principal
import bg.taxfiller.security.Scopes
import bg.taxfiller.security.authz.Requires
import bg.taxfiller.security.authz.ServiceCall
import org.springframework.http.ResponseEntity
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PutMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RequestParam
import org.springframework.web.bind.annotation.RestController

/**
 * What other services read: every flag with its targeting for one environment. Services only (P06): a client-credentials
 * token for admin-service with the `flags:read` scope (`@ServiceCall`, checked again in the service), not a catalogue
 * permission: no service set of the catalogue covers it yet.
 */
@RestController
class SnapshotController(
    private val snapshots: FlagSnapshotService,
    private val mapper: FlagDtoMapper,
) {
    @GetMapping("/flags/snapshot")
    @ServiceCall(scope = Scopes.FLAGS_READ)
    fun snapshot(
        principal: Principal,
        @RequestParam(required = false) environment: String?,
    ): FlagSnapshotDto = mapper.toDto(snapshots.snapshot(principal, environment))
}

/** The admin panel's flag endpoints. Each declares `admin.flags.write` (only ADMIN holds it); there is no separate read permission. */
@RestController
@RequestMapping("/admin/flags")
class AdminFlagController(
    private val admin: FlagAdminService,
    private val mapper: FlagDtoMapper,
) {
    @GetMapping
    @Requires("admin.flags.write")
    fun list(
        principal: Principal,
        @RequestParam(required = false) environment: String?,
    ): AdminFlagListDto {
        val (env, listings) = admin.list(principal, environment)
        return AdminFlagListDto(env, listings.map(mapper::toDto))
    }

    /** Replaces the rule of one flag in one environment; an unknown key is a 404. */
    @PutMapping("/{key}")
    @Requires("admin.flags.write")
    fun update(
        principal: Principal,
        @PathVariable key: String,
        @RequestParam(required = false) environment: String?,
        @RequestBody body: UpdateFlagRequest,
    ): ResponseEntity<Void> {
        admin.update(principal, key, environment, mapper.toRule(body))
        return ResponseEntity.noContent().build()
    }

    @GetMapping("/{key}/history")
    @Requires("admin.flags.write")
    fun history(
        principal: Principal,
        @PathVariable key: String,
        @RequestParam(required = false) environment: String?,
    ): List<FlagChangeDto> = admin.history(principal, key, environment).map(mapper::toDto)

    /** Dry run: the value this subject (and roles, comma separated) would get now. */
    @GetMapping("/{key}/evaluate")
    @Requires("admin.flags.write")
    fun evaluate(
        principal: Principal,
        @PathVariable key: String,
        @RequestParam(required = false) environment: String?,
        @RequestParam(required = false) subject: String?,
        @RequestParam(required = false, defaultValue = "") roles: String,
    ): EvaluationDto {
        val context = EvalContext(subject?.takeIf { it.isNotBlank() }, roles.split(',').filter { it.isNotBlank() }.toSet())
        val (env, value) = admin.evaluate(principal, key, environment, context)
        return EvaluationDto(key, env, value)
    }
}
