package bg.taxfiller.work.controller

import bg.taxfiller.security.Principal
import bg.taxfiller.security.authz.Requires
import bg.taxfiller.security.authz.ResourceTypes
import bg.taxfiller.work.dto.CapacitySettingsDto
import bg.taxfiller.work.dto.MemberHoursDto
import bg.taxfiller.work.dto.WeeklyHoursInput
import bg.taxfiller.work.mapper.RecordDtoMapper
import bg.taxfiller.work.service.CapacitySettingService
import jakarta.validation.Valid
import org.springframework.http.ResponseEntity
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PutMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RestController
import java.math.RoundingMode
import java.util.UUID

/**
 * Weekly working hours per firm and per member (`/v1/capacity/settings`, AF36, behind `firm.reports`): everyone with
 * `report.read` reads them, `firm.manage` (a partner) sets them.
 */
@RestController
@RequestMapping("/capacity/settings")
class CapacitySettingController(
    private val settings: CapacitySettingService,
    private val mapper: RecordDtoMapper,
) {
    @GetMapping
    @Requires("report.read", resource = ResourceTypes.ACTIVE_FIRM)
    fun get(principal: Principal): CapacitySettingsDto {
        val (set, fallback) = settings.get(mapper.caller(principal))
        return CapacitySettingsDto(
            (set.default ?: fallback).setScale(2, RoundingMode.HALF_UP).toPlainString(),
            set.default != null,
            set.members.map { MemberHoursDto(it.key, it.value.toPlainString()) },
        )
    }

    @PutMapping("/default")
    @Requires("firm.manage", resource = ResourceTypes.ACTIVE_FIRM)
    fun setDefault(
        principal: Principal,
        @Valid @RequestBody body: WeeklyHoursInput,
    ): ResponseEntity<Void> {
        settings.setDefault(mapper.caller(principal), body.weeklyHours)
        return ResponseEntity.noContent().build()
    }

    @PutMapping("/members/{memberId}")
    @Requires("firm.manage", resource = ResourceTypes.ACTIVE_FIRM)
    fun setMember(
        principal: Principal,
        @PathVariable memberId: UUID,
        @Valid @RequestBody body: WeeklyHoursInput,
    ): ResponseEntity<Void> {
        settings.setMember(mapper.caller(principal), memberId, body.weeklyHours)
        return ResponseEntity.noContent().build()
    }
}
