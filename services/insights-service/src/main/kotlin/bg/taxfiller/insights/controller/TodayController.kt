package bg.taxfiller.insights.controller

import bg.taxfiller.insights.dto.TodayDto
import bg.taxfiller.insights.mapper.TodayDtoMapper
import bg.taxfiller.insights.service.TodayService
import bg.taxfiller.security.Principal
import bg.taxfiller.security.authz.Requires
import bg.taxfiller.security.authz.ResourceTypes
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RestController

/** The Today page's counts for one member (`/v1/today/{memberId}`); `memberId` is the member's account id. */
@RestController
@RequestMapping("/today")
class TodayController(
    private val today: TodayService,
    private val mapper: TodayDtoMapper,
) {
    @GetMapping("/{memberId}")
    @Requires("job.read", resource = ResourceTypes.ACTIVE_FIRM)
    fun get(
        principal: Principal,
        @PathVariable memberId: String,
    ): TodayDto = mapper.toDto(today.today(principal, memberId))
}
