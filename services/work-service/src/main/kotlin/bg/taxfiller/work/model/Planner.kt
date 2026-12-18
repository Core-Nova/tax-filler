package bg.taxfiller.work.model

import java.math.BigDecimal
import java.time.LocalDate
import java.util.UUID

/** One job or task in the planner's week; [hoursLeft] is a job's unspent budget, null for a task or a job without a budget. */
data class PlannerItem(
    val kind: String,
    val id: UUID,
    val title: String,
    val clientId: UUID?,
    val due: LocalDate?,
    val status: String,
    val hoursLeft: BigDecimal?,
)

/** A member's week in the planner: capacity against planned hours, and the work due that week that is theirs. */
data class PlannerMember(
    val memberId: String,
    val capacityHours: BigDecimal,
    val plannedHours: BigDecimal,
    val absenceHours: BigDecimal,
    val items: List<PlannerItem>,
)

/** The planner's week: every member, and the work due that week that nobody has. */
data class PlannerWeek(
    val week: String,
    val members: List<PlannerMember>,
    val unassigned: List<PlannerItem>,
)

/** A request to hand a job (to its preparer) or a task (to its assignee) to [memberId]. */
data class PlannerMove(
    val kind: String,
    val id: UUID,
    val memberId: UUID,
)
