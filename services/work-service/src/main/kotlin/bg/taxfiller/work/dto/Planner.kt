package bg.taxfiller.work.dto

import jakarta.validation.constraints.NotNull
import jakarta.validation.constraints.Pattern
import java.util.UUID

/** `PlannerItem`: a job or task of the planner's week; [hoursLeft] is a job's unspent budget in hours, left out otherwise. */
data class PlannerItemDto(
    val kind: String,
    val id: UUID,
    val title: String,
    val clientId: UUID?,
    val due: String?,
    val status: String,
    val hoursLeft: String?,
)

/** `PlannerMember`: capacity, absence and planned hours of one member's week (decimal strings) and their work due that week. */
data class PlannerMemberDto(
    val memberId: String,
    val capacityHours: String,
    val plannedHours: String,
    val absenceHours: String,
    val items: List<PlannerItemDto>,
)

/** `PlannerWeek`: `GET /v1/planner/week`. */
data class PlannerWeekDto(
    val week: String,
    val members: List<PlannerMemberDto>,
    val unassigned: List<PlannerItemDto>,
)

/** `PlannerMoveInput`: hand a job (its preparer) or a task (its assignee) to an active member. */
data class PlannerMoveInput(
    @field:NotNull @field:Pattern(regexp = "job|task") val kind: String? = null,
    @field:NotNull val id: UUID? = null,
    @field:NotNull val memberId: UUID? = null,
)

/** `PlannerMoveResult`: the record's version after the move. */
data class PlannerMoveResultDto(
    val kind: String,
    val id: UUID,
    val memberId: UUID,
    val version: Int,
)
