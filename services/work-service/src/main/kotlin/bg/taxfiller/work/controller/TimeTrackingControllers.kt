package bg.taxfiller.work.controller

import bg.taxfiller.common.CurrencyCalendar
import bg.taxfiller.records.AbsenceCover
import bg.taxfiller.security.Principal
import bg.taxfiller.security.authz.Requires
import bg.taxfiller.security.authz.ResourceTypes
import bg.taxfiller.work.dto.MemberRatesDto
import bg.taxfiller.work.dto.MemberRatesInput
import bg.taxfiller.work.dto.RoundingInput
import bg.taxfiller.work.dto.ServiceRatesDto
import bg.taxfiller.work.dto.ServiceRatesInput
import bg.taxfiller.work.dto.StartTimerInput
import bg.taxfiller.work.dto.StopTimerInput
import bg.taxfiller.work.dto.StoppedTimerDto
import bg.taxfiller.work.dto.TimeEntryData
import bg.taxfiller.work.dto.TimeSettingsDto
import bg.taxfiller.work.dto.TimeValueItemDto
import bg.taxfiller.work.dto.TimeValuesDto
import bg.taxfiller.work.dto.TimerDto
import bg.taxfiller.work.dto.TimerStateDto
import bg.taxfiller.work.mapper.RecordDtoMapper
import bg.taxfiller.work.service.TimeSettingsService
import bg.taxfiller.work.service.TimeValueService
import bg.taxfiller.work.service.TimerService
import bg.taxfiller.work.service.TimerState
import bg.taxfiller.work.service.TimerTarget
import jakarta.validation.Valid
import org.springframework.format.annotation.DateTimeFormat
import org.springframework.http.ResponseEntity
import org.springframework.web.bind.annotation.DeleteMapping
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.PutMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RequestParam
import org.springframework.web.bind.annotation.RestController
import java.math.RoundingMode
import java.time.Clock
import java.time.LocalDate
import java.util.UUID

private fun money(value: java.math.BigDecimal?): String? = value?.setScale(2, RoundingMode.HALF_UP)?.toPlainString()

/**
 * The member's own timer (`/v1/timer`, AF24, behind `firm.time_tracking`): `time.submit` for every route, and only ever
 * the caller's own timer.
 */
@RestController
@RequestMapping("/timer")
class TimerController(
    private val timers: TimerService,
    private val mapper: RecordDtoMapper,
) {
    @GetMapping
    @Requires("time.submit", resource = ResourceTypes.ACTIVE_FIRM)
    fun current(principal: Principal): TimerStateDto = stateOf(timers.current(mapper.caller(principal)))

    @PostMapping("/start")
    @Requires("time.submit", resource = ResourceTypes.ACTIVE_FIRM)
    fun start(
        principal: Principal,
        @Valid @RequestBody body: StartTimerInput,
    ): TimerStateDto {
        val started = timers.start(mapper.caller(principal), TimerTarget(body.jobId, body.taskId, body.billable))
        return stateOf(started.state).copy(
            stoppedEntryId =
                started.stopped
                    ?.entry
                    ?.record
                    ?.id,
            stoppedMinutes = started.stopped?.minutes,
        )
    }

    @PostMapping("/pause")
    @Requires("time.submit", resource = ResourceTypes.ACTIVE_FIRM)
    fun pause(principal: Principal): TimerStateDto = stateOf(timers.pause(mapper.caller(principal)))

    @PostMapping("/resume")
    @Requires("time.submit", resource = ResourceTypes.ACTIVE_FIRM)
    fun resume(principal: Principal): TimerStateDto = stateOf(timers.resume(mapper.caller(principal)))

    @PostMapping("/stop")
    @Requires("time.submit", resource = ResourceTypes.ACTIVE_FIRM)
    fun stop(
        principal: Principal,
        @Valid @RequestBody(required = false) body: StopTimerInput?,
    ): StoppedTimerDto {
        val stopped = timers.stop(mapper.caller(principal), body?.note)
        return StoppedTimerDto(stopped.entry?.let { mapper.envelope(it, TimeEntryData::class.java) }, stopped.minutes)
    }

    @DeleteMapping
    @Requires("time.submit", resource = ResourceTypes.ACTIVE_FIRM)
    fun discard(principal: Principal): ResponseEntity<Void> {
        timers.discard(mapper.caller(principal))
        return ResponseEntity.noContent().build()
    }

    private fun stateOf(state: TimerState): TimerStateDto =
        TimerStateDto(
            state.timer?.let {
                TimerDto(it.jobId, it.taskId, it.clientId, it.billable, it.paused, it.startedAt, it.elapsedSeconds(state.now))
            },
            state.now,
        )
}

/**
 * The firm's rounding rule and rates (`/v1/time-settings`, AF24, behind `firm.time_tracking`): everyone who reads jobs
 * reads the rounding and the billable rates; cost rates come only with `firm.manage`, which also sets everything.
 */
@RestController
@RequestMapping("/time-settings")
class TimeSettingsController(
    private val settings: TimeSettingsService,
    private val mapper: RecordDtoMapper,
    private val currencies: CurrencyCalendar,
    private val clock: Clock,
) {
    @GetMapping
    @Requires("job.read", resource = ResourceTypes.ACTIVE_FIRM)
    fun get(principal: Principal): TimeSettingsDto {
        val (cards, manager) = settings.get(mapper.caller(principal))
        return TimeSettingsDto(
            cards.rounding.minutes,
            cards.rounding.mode.key,
            currencies.currencyOf(AbsenceCover.dayOf(clock.instant()).year),
            manager,
            cards.members.map { MemberRatesDto(it.key, money(it.value.billableRate), money(it.value.costRate)) },
            cards.services.map { ServiceRatesDto(it.key, money(it.value.billableRate), it.value.billable) },
        )
    }

    @PutMapping("/rounding")
    @Requires("firm.manage", resource = ResourceTypes.ACTIVE_FIRM)
    fun setRounding(
        principal: Principal,
        @RequestBody body: RoundingInput,
    ): ResponseEntity<Void> {
        settings.setRounding(mapper.caller(principal), body.minutes, body.mode)
        return ResponseEntity.noContent().build()
    }

    @PutMapping("/members/{memberId}")
    @Requires("firm.manage", resource = ResourceTypes.ACTIVE_FIRM)
    fun setMember(
        principal: Principal,
        @PathVariable memberId: UUID,
        @RequestBody body: MemberRatesInput,
    ): ResponseEntity<Void> {
        settings.setMember(mapper.caller(principal), memberId, body.billableRate, body.costRate)
        return ResponseEntity.noContent().build()
    }

    @PutMapping("/services/{serviceKey}")
    @Requires("firm.manage", resource = ResourceTypes.ACTIVE_FIRM)
    fun setService(
        principal: Principal,
        @PathVariable serviceKey: String,
        @RequestBody body: ServiceRatesInput,
    ): ResponseEntity<Void> {
        settings.setService(mapper.caller(principal), serviceKey, body.billableRate, body.billable)
        return ResponseEntity.noContent().build()
    }
}

/**
 * What time is worth per client group (`/v1/time-values`, AF24, behind `firm.time_tracking`): `report.read`, read by
 * insights-service with the caller's token. Client groups the caller may not see are left out; the cost is only in the
 * answer for `firm.manage`.
 */
@RestController
@RequestMapping("/time-values")
class TimeValueController(
    private val values: TimeValueService,
    private val mapper: RecordDtoMapper,
) {
    @GetMapping
    @Requires("report.read", resource = ResourceTypes.ACTIVE_FIRM)
    fun summary(
        principal: Principal,
        @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) from: LocalDate,
        @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) to: LocalDate,
    ): TimeValuesDto {
        val (rows, costs) = values.summary(mapper.caller(principal), from, to)
        return TimeValuesDto(
            from,
            to,
            rows.map {
                TimeValueItemDto(
                    it.clientId,
                    it.currency,
                    it.billableMinutes,
                    it.billedMinutes,
                    it.unratedMinutes,
                    money(it.billableValue)!!,
                    money(it.billedValue)!!,
                    money(it.wipValue)!!,
                    if (costs) money(it.cost) else null,
                    if (costs) it.costedMinutes else null,
                )
            },
        )
    }
}
