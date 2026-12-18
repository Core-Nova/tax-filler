package bg.taxfiller.work.dto

import bg.taxfiller.records.RecordEnvelope
import com.fasterxml.jackson.annotation.JsonInclude
import jakarta.validation.constraints.Size
import java.math.BigDecimal
import java.time.Instant
import java.util.UUID

/** `POST /v1/timer/start`: a job or a task (or neither: firm time); [billable] null takes the service's default. */
data class StartTimerInput(
    val jobId: UUID? = null,
    val taskId: UUID? = null,
    val billable: Boolean? = null,
)

/** `POST /v1/timer/stop`: an optional note for the entry the timer makes. */
data class StopTimerInput(
    @field:Size(max = 200) val note: String? = null,
)

/** A running or paused timer; [elapsedSeconds] is counted by the server at [TimerStateDto.serverTime]. */
@JsonInclude(JsonInclude.Include.NON_NULL)
data class TimerDto(
    val jobId: UUID?,
    val taskId: UUID?,
    val clientId: UUID?,
    val billable: Boolean,
    val paused: Boolean,
    val startedAt: Instant,
    val elapsedSeconds: Long,
)

/** `GET /v1/timer` and the state after start, pause and resume: [timer] is null when none runs. */
@JsonInclude(JsonInclude.Include.ALWAYS)
data class TimerStateDto(
    val timer: TimerDto?,
    val serverTime: Instant,
    /** The id of the entry the timer stopped to make room for this one (start only). */
    val stoppedEntryId: UUID? = null,
    val stoppedMinutes: Int? = null,
)

/** `POST /v1/timer/stop`: the entry made (null when the timer had run no second) and its minutes. */
@JsonInclude(JsonInclude.Include.ALWAYS)
data class StoppedTimerDto(
    val entry: RecordEnvelope<TimeEntryData>?,
    val minutes: Int,
)

/** The body of the rounding rule: [minutes] one of 1, 5, 6, 10, 15, 30, 60; [mode] `up` or `nearest`. */
data class RoundingInput(
    val minutes: Int? = null,
    val mode: String? = null,
)

/** The body of a member's rates (null takes a rate away; both null takes the row away). */
data class MemberRatesInput(
    val billableRate: BigDecimal? = null,
    val costRate: BigDecimal? = null,
)

/** The body of a service's billable rate and of whether its time is billable by default. */
data class ServiceRatesInput(
    val billableRate: BigDecimal? = null,
    val billable: Boolean? = null,
)

/** `GET /v1/time-settings`. [costRate] is only there for a caller with `firm.manage`; [currency] is the rule pack's for this year. */
@JsonInclude(JsonInclude.Include.NON_NULL)
data class TimeSettingsDto(
    val roundingMinutes: Int,
    val roundingMode: String,
    val currency: String?,
    val canManage: Boolean,
    val members: List<MemberRatesDto>,
    val services: List<ServiceRatesDto>,
)

@JsonInclude(JsonInclude.Include.NON_NULL)
data class MemberRatesDto(
    val memberId: String,
    val billableRate: String?,
    val costRate: String?,
)

@JsonInclude(JsonInclude.Include.NON_NULL)
data class ServiceRatesDto(
    val serviceKey: String,
    val billableRate: String?,
    val billable: Boolean?,
)

/** `GET /v1/time-values`: the period's time per client group and currency; [cost] only for `firm.manage` (else absent). */
data class TimeValuesDto(
    val from: java.time.LocalDate,
    val to: java.time.LocalDate,
    val items: List<TimeValueItemDto>,
)

@JsonInclude(JsonInclude.Include.NON_NULL)
data class TimeValueItemDto(
    val clientId: UUID?,
    val currency: String,
    val billableMinutes: Long,
    val billedMinutes: Long,
    val unratedMinutes: Long,
    val billableValue: String,
    val billedValue: String,
    val wipValue: String,
    val cost: String?,
    val costedMinutes: Long?,
)
