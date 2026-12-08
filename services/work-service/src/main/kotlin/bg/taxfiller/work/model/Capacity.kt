package bg.taxfiller.work.model

import java.math.BigDecimal
import java.time.LocalDate
import java.util.UUID

/** One member's ISO week: hours available after absences, hours absent and hours planned. */
data class CapacityLine(
    val memberId: String,
    val week: String,
    val capacityHours: BigDecimal,
    val plannedHours: BigDecimal,
    val absenceHours: BigDecimal,
)

/** The weeks asked for and whom for. */
data class CapacityQuery(
    val from: LocalDate?,
    val to: LocalDate?,
    val member: UUID?,
)
