package bg.taxfiller.notification.controller

import bg.taxfiller.notification.dto.DeviceDto
import bg.taxfiller.notification.dto.DeviceListDto
import bg.taxfiller.notification.dto.DeviceRegistrationDto
import bg.taxfiller.notification.dto.InboxDto
import bg.taxfiller.notification.dto.PreferencesDto
import bg.taxfiller.notification.dto.PreferencesUpdateDto
import bg.taxfiller.notification.mapper.NotificationDtoMapper
import bg.taxfiller.notification.service.DeviceTokenService
import bg.taxfiller.notification.service.InboxService
import bg.taxfiller.notification.service.PreferenceService
import bg.taxfiller.security.Principal
import bg.taxfiller.security.authz.Requires
import bg.taxfiller.security.authz.ResourceTypes
import bg.taxfiller.web.NotFoundException
import org.springframework.http.HttpStatus
import org.springframework.http.ResponseEntity
import org.springframework.web.bind.annotation.DeleteMapping
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.PutMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RequestParam
import org.springframework.web.bind.annotation.ResponseStatus
import org.springframework.web.bind.annotation.RestController
import java.util.UUID

/**
 * The caller's own notification settings, push devices and in-app notices (AX11). Every route is about the signed-in
 * account itself (`account.manage` on SELF, the owner in person: a delegate cannot change someone's notifications).
 */
@RestController
@RequestMapping("/notifications")
class NotificationController(
    private val preferences: PreferenceService,
    private val devices: DeviceTokenService,
    private val inbox: InboxService,
    private val mapper: NotificationDtoMapper,
) {
    @GetMapping("/preferences")
    @Requires(PERMISSION, resource = ResourceTypes.SELF)
    fun preferences(principal: Principal): PreferencesDto {
        val view = preferences.view(accountOf(principal))
        return mapper.toDto(view.preferences, view.entries)
    }

    @PutMapping("/preferences")
    @Requires(PERMISSION, resource = ResourceTypes.SELF)
    fun updatePreferences(
        principal: Principal,
        @RequestBody body: PreferencesUpdateDto,
    ): PreferencesDto {
        val view = preferences.update(accountOf(principal), mapper.toChange(body))
        return mapper.toDto(view.preferences, view.entries)
    }

    @GetMapping("/devices")
    @Requires(PERMISSION, resource = ResourceTypes.SELF)
    fun devices(principal: Principal): DeviceListDto = DeviceListDto(devices.list(accountOf(principal)).map(mapper::toDto))

    @PostMapping("/devices")
    @Requires(PERMISSION, resource = ResourceTypes.SELF)
    fun registerDevice(
        principal: Principal,
        @RequestBody body: DeviceRegistrationDto,
    ): ResponseEntity<DeviceDto> {
        val registration = devices.register(accountOf(principal), body.token, body.platform)
        val status = if (registration.created) HttpStatus.CREATED else HttpStatus.OK
        return ResponseEntity.status(status).body(mapper.toDto(registration.device))
    }

    @DeleteMapping("/devices/{id}")
    @Requires(PERMISSION, resource = ResourceTypes.SELF)
    @ResponseStatus(HttpStatus.NO_CONTENT)
    fun removeDevice(
        principal: Principal,
        @PathVariable id: String,
    ) {
        if (!devices.remove(accountOf(principal), idOf(id))) throw NotFoundException()
    }

    @GetMapping("/inbox")
    @Requires(PERMISSION, resource = ResourceTypes.SELF)
    fun inbox(
        principal: Principal,
        @RequestParam(defaultValue = "50") limit: Int,
    ): InboxDto {
        val items = inbox.list(accountOf(principal), limit.coerceIn(1, MAX_LIMIT))
        return InboxDto(items.map { mapper.toDto(it.delivery, it.notice) })
    }

    @PostMapping("/inbox/{id}/read")
    @Requires(PERMISSION, resource = ResourceTypes.SELF)
    @ResponseStatus(HttpStatus.NO_CONTENT)
    fun markRead(
        principal: Principal,
        @PathVariable id: String,
    ) {
        if (!inbox.markRead(accountOf(principal), idOf(id))) throw NotFoundException()
    }

    private fun accountOf(principal: Principal): UUID =
        runCatching { UUID.fromString(principal.subject) }.getOrNull() ?: throw NotFoundException()

    private fun idOf(id: String): UUID = runCatching { UUID.fromString(id) }.getOrNull() ?: throw NotFoundException()

    private companion object {
        const val PERMISSION = "account.manage"
        const val MAX_LIMIT = 100
    }
}
