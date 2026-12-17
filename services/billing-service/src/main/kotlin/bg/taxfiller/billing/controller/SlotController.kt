package bg.taxfiller.billing.controller

import bg.taxfiller.billing.dto.SlotEntitlementRequest
import bg.taxfiller.billing.dto.SlotsData
import bg.taxfiller.billing.model.SlotCount
import bg.taxfiller.billing.model.ValidationFailedException
import bg.taxfiller.billing.service.SlotResources
import bg.taxfiller.billing.service.SlotService
import bg.taxfiller.security.Principal
import bg.taxfiller.security.authz.Requires
import bg.taxfiller.security.authz.ResourceTypes
import jakarta.validation.Valid
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PutMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RequestParam
import org.springframework.web.bind.annotation.RestController
import java.util.UUID

/**
 * A workspace's client slots (AC08, flag `accountant.slots`). Reads need `slots.read` on the workspace
 * (`workspace` resource: the workspace relationship of the verified own workspace, or staff); setting the number bought
 * is staff only (`slots.manage`, ADMIN) and leaves a decision record.
 */
@RestController
@RequestMapping("/workspaces/{id}/slots")
class SlotController(
    private val slots: SlotService,
) {
    @GetMapping
    @Requires("slots.read", resource = SlotResources.WORKSPACE)
    fun get(
        @PathVariable id: UUID,
        @RequestParam(required = false) season: Int?,
        @RequestParam(required = false) taxpayerId: UUID?,
    ): SlotsData = view(slots.count(id, season ?: throw ValidationFailedException("season", "required"), taxpayerId))

    /** The cached counter other services read for the decision `slotAvailable` (`held` when `taxpayerId` is given). */
    @GetMapping("/{season}/facts")
    @Requires("slots.read", resource = SlotResources.WORKSPACE)
    fun facts(
        @PathVariable id: UUID,
        @PathVariable season: Int,
        @RequestParam(required = false) taxpayerId: UUID?,
    ): SlotsData = view(slots.count(id, season, taxpayerId, cached = true))

    @PutMapping("/{season}")
    @Requires("slots.manage", resource = ResourceTypes.PLATFORM)
    fun set(
        principal: Principal,
        @PathVariable id: UUID,
        @PathVariable season: Int,
        @Valid @RequestBody body: SlotEntitlementRequest,
    ): SlotsData = view(slots.setLimit(id, season, body.count, principal.subject))

    private fun view(count: SlotCount) = SlotsData(count.season, count.used, count.limit, count.held)
}
