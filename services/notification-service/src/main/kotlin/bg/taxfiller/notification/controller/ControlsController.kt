package bg.taxfiller.notification.controller

import bg.taxfiller.notification.dto.ControlsDto
import bg.taxfiller.notification.dto.FirmDefaultsDto
import bg.taxfiller.notification.dto.FirmDefaultsUpdateDto
import bg.taxfiller.notification.dto.MuteRequestDto
import bg.taxfiller.notification.dto.UrgentOnlyDto
import bg.taxfiller.notification.mapper.ControlsDtoMapper
import bg.taxfiller.notification.service.ControlsService
import bg.taxfiller.notification.service.FirmDefaultsService
import bg.taxfiller.security.Principal
import bg.taxfiller.security.authz.Requires
import bg.taxfiller.security.authz.ResourceTypes
import bg.taxfiller.web.NotFoundException
import org.springframework.http.HttpStatus
import org.springframework.web.bind.annotation.DeleteMapping
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PutMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.ResponseStatus
import org.springframework.web.bind.annotation.RestController
import java.util.UUID

/**
 * The caller's mutes and "urgent only" in the firm of their token (AF20). Like the preferences, every route is about the
 * signed-in account itself (`account.manage` on SELF, the owner in person); the firm is the token's `ws`, never a
 * request field, and a caller without an active firm gets 404.
 */
@RestController
@RequestMapping("/notifications/controls")
class ControlsController(
    private val controls: ControlsService,
    private val mapper: ControlsDtoMapper,
) {
    @GetMapping
    @Requires(PERMISSION, resource = ResourceTypes.SELF)
    fun controls(principal: Principal): ControlsDto = mapper.toDto(controls.view(accountOf(principal), firmOf(principal)))

    @PutMapping("/urgent-only")
    @Requires(PERMISSION, resource = ResourceTypes.SELF)
    fun urgentOnly(
        principal: Principal,
        @RequestBody body: UrgentOnlyDto,
    ): ControlsDto = mapper.toDto(controls.setUrgentOnly(accountOf(principal), firmOf(principal), body.enabled))

    @PutMapping("/mutes")
    @Requires(PERMISSION, resource = ResourceTypes.SELF)
    fun mute(
        principal: Principal,
        @RequestBody body: MuteRequestDto,
    ): ControlsDto = mapper.toDto(controls.mute(accountOf(principal), firmOf(principal), mapper.toMute(body)))

    @DeleteMapping("/mutes/{kind}/{sourceId}")
    @Requires(PERMISSION, resource = ResourceTypes.SELF)
    @ResponseStatus(HttpStatus.NO_CONTENT)
    fun unmute(
        principal: Principal,
        @PathVariable kind: String,
        @PathVariable sourceId: String,
    ) {
        val muteKind = mapper.kind(kind) ?: throw NotFoundException()
        val source = runCatching { UUID.fromString(sourceId) }.getOrNull() ?: throw NotFoundException()
        if (!controls.unmute(accountOf(principal), firmOf(principal), muteKind, source)) throw NotFoundException()
    }

    private companion object {
        const val PERMISSION = "account.manage"
    }
}

/**
 * The firm's defaults for the notification grid (AF20): read with `firm.read`, changed with `firm.manage`, both on the
 * caller's active firm, so a firm sees and changes only its own. Changing a default never changes a member's own choice.
 */
@RestController
@RequestMapping("/notifications/firm-defaults")
class FirmDefaultsController(
    private val defaults: FirmDefaultsService,
    private val mapper: ControlsDtoMapper,
) {
    @GetMapping
    @Requires("firm.read", resource = ResourceTypes.ACTIVE_FIRM)
    fun defaults(principal: Principal): FirmDefaultsDto {
        val account = accountOf(principal)
        return mapper.toDto(defaults.view(firmOf(principal)), defaults.localeOf(account))
    }

    @PutMapping
    @Requires("firm.manage", resource = ResourceTypes.ACTIVE_FIRM)
    fun update(
        principal: Principal,
        @RequestBody body: FirmDefaultsUpdateDto,
    ): FirmDefaultsDto {
        val account = accountOf(principal)
        return mapper.toDto(defaults.update(firmOf(principal), mapper.toChanges(body)), defaults.localeOf(account))
    }
}
