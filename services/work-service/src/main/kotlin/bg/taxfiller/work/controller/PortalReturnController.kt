package bg.taxfiller.work.controller

import bg.taxfiller.security.Principal
import bg.taxfiller.security.authz.DecidedInService
import bg.taxfiller.work.dto.PortalReturnList
import bg.taxfiller.work.model.ValidationFailedException
import bg.taxfiller.work.service.PortalReturnService
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RequestParam
import org.springframework.web.bind.annotation.RestController
import java.util.UUID

/** The client group's personal returns as its portal contact sees them (`/v1/portal/returns`, AF59, AF60). */
@RestController
@RequestMapping("/portal/returns")
class PortalReturnController(
    private val records: RecordEndpoints,
    private val returns: PortalReturnService,
) {
    @GetMapping
    @DecidedInService("portal.read", reason = "the contact's access on the client group named in the query is read from portal access")
    fun list(
        principal: Principal,
        @RequestParam(required = false) client: UUID?,
    ): PortalReturnList = returns.list(records.mapper.caller(principal), client ?: throw ValidationFailedException("client", "required"))
}
