package bg.taxfiller.work.controller

import bg.taxfiller.security.Principal
import bg.taxfiller.security.authz.Requires
import bg.taxfiller.security.authz.ResourceTypes
import bg.taxfiller.work.dto.HandBackResponse
import bg.taxfiller.work.service.AbsenceCoverService
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RestController

/** `GET /v1/hand-back` (AF05): what the cover took of the caller's tasks while they were away; the caller's own, always. */
@RestController
@RequestMapping("/hand-back")
class HandBackController(
    private val records: RecordEndpoints,
    private val cover: AbsenceCoverService,
) {
    @GetMapping
    @Requires("job.read", resource = ResourceTypes.ACTIVE_FIRM)
    fun get(principal: Principal): HandBackResponse = HandBackResponse(cover.handBack(records.mapper.caller(principal)))
}
