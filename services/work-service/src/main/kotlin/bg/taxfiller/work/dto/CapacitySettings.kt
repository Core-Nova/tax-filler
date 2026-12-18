package bg.taxfiller.work.dto

import jakarta.validation.constraints.DecimalMax
import jakarta.validation.constraints.DecimalMin
import jakarta.validation.constraints.Digits
import java.math.BigDecimal

/** `GET /v1/capacity/settings`: [defaultWeeklyHours] applies to a member without own hours (the firm's, else the configured default). */
data class CapacitySettingsDto(
    val defaultWeeklyHours: String,
    val firmDefaultSet: Boolean,
    val members: List<MemberHoursDto>,
)

data class MemberHoursDto(
    val memberId: String,
    val weeklyHours: String,
)

/** The body of a capacity setting: the hours of a week (0 to 80, two places); null on a member takes their own hours away. */
data class WeeklyHoursInput(
    @field:DecimalMin("0") @field:DecimalMax("80") @field:Digits(integer = 2, fraction = 2) val weeklyHours: BigDecimal? = null,
)
