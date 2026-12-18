package bg.taxfiller.work.controller

import bg.taxfiller.security.Principal
import bg.taxfiller.security.authz.DecidedInService
import bg.taxfiller.work.dto.PortalRequestList
import bg.taxfiller.work.service.PortalRequestService
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RestController

/** The document requests a client's portal contact answers (`/v1/portal/requests`, AF09). */
@RestController
@RequestMapping("/portal/requests")
class PortalRequestController(
    private val records: RecordEndpoints,
    private val portal: PortalRequestService,
) {
    @GetMapping
    @DecidedInService(
        "portal.upload",
        reason = "a list: each client group the contact holds the upload right on is read from portal access",
    )
    fun list(principal: Principal): PortalRequestList = portal.list(records.mapper.caller(principal))
}
