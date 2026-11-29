package bg.taxfiller.admin.controller

import bg.taxfiller.admin.dto.UsageDailyDto
import bg.taxfiller.admin.dto.UsageFunnelDto
import bg.taxfiller.admin.dto.UsageSummaryDto
import bg.taxfiller.admin.mapper.UsageDtoMapper
import bg.taxfiller.admin.service.UsageQueryService
import bg.taxfiller.security.Principal
import bg.taxfiller.security.authz.Requires
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RequestParam
import org.springframework.web.bind.annotation.RestController

/**
 * Usage counters for the admin panel (contracts/events/usage.md). The range parameters are plain strings
 * on purpose: the service validates them and answers with a problem body that names the mistake.
 */
@RestController
@RequestMapping("/usage")
class UsageController(
    private val usage: UsageQueryService,
    private val mapper: UsageDtoMapper,
) {
    @GetMapping("/summary")
    @Requires("usage.read")
    fun summary(principal: Principal): UsageSummaryDto = mapper.toDto(usage.summary(principal))

    @GetMapping("/daily")
    @Requires("usage.read")
    fun daily(
        principal: Principal,
        @RequestParam(required = false) from: String?,
        @RequestParam(required = false) to: String?,
        @RequestParam(required = false) taxYear: String?,
    ): UsageDailyDto = mapper.toDto(usage.daily(principal, from, to, taxYear))

    @GetMapping("/funnel")
    @Requires("usage.read")
    fun funnel(
        principal: Principal,
        @RequestParam(required = false) from: String?,
        @RequestParam(required = false) to: String?,
        @RequestParam(required = false) taxYear: String?,
    ): UsageFunnelDto = mapper.funnelToDto(usage.funnel(principal, from, to, taxYear))
}
