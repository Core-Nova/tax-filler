package bg.taxfiller.work.controller

import bg.taxfiller.security.Principal
import bg.taxfiller.security.authz.Requires
import bg.taxfiller.security.authz.ResourceTypes
import bg.taxfiller.work.dto.PlannerItemDto
import bg.taxfiller.work.dto.PlannerMemberDto
import bg.taxfiller.work.dto.PlannerMoveInput
import bg.taxfiller.work.dto.PlannerMoveResultDto
import bg.taxfiller.work.dto.PlannerWeekDto
import bg.taxfiller.work.mapper.RecordDtoMapper
import bg.taxfiller.work.model.PlannerItem
import bg.taxfiller.work.model.PlannerMove
import bg.taxfiller.work.service.WeekPlanService
import jakarta.validation.Valid
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RequestParam
import org.springframework.web.bind.annotation.RestController
import java.math.BigDecimal
import java.math.RoundingMode

private fun hours(value: BigDecimal): String = value.setScale(2, RoundingMode.HALF_UP).toPlainString()

private fun itemOf(item: PlannerItem) =
    PlannerItemDto(item.kind, item.id, item.title, item.clientId, item.due?.toString(), item.status, item.hoursLeft?.let(::hours))

/**
 * The planner (`/v1/planner`, AF36, behind `firm.reports`): the week of every member against their capacity
 * (`report.read`) and handing a job or task to another active member (`firm.manage`).
 */
@RestController
@RequestMapping("/planner")
class PlannerController(
    private val planner: WeekPlanService,
    private val mapper: RecordDtoMapper,
) {
    @GetMapping("/week")
    @Requires("report.read", resource = ResourceTypes.ACTIVE_FIRM)
    fun week(
        principal: Principal,
        @RequestParam(required = false) week: String?,
    ): PlannerWeekDto {
        val plan = planner.week(mapper.caller(principal), week)
        val members =
            plan.members.map {
                PlannerMemberDto(
                    it.memberId,
                    hours(it.capacityHours),
                    hours(it.plannedHours),
                    hours(it.absenceHours),
                    it.items.map(::itemOf),
                )
            }
        return PlannerWeekDto(plan.week, members, plan.unassigned.map(::itemOf))
    }

    @PostMapping("/moves")
    @Requires("firm.manage", resource = ResourceTypes.ACTIVE_FIRM)
    fun move(
        principal: Principal,
        @Valid @RequestBody body: PlannerMoveInput,
    ): PlannerMoveResultDto {
        val move = PlannerMove(body.kind!!, body.id!!, body.memberId!!)
        val version = planner.move(mapper.caller(principal), move)
        return PlannerMoveResultDto(move.kind, move.id, move.memberId, version)
    }
}
