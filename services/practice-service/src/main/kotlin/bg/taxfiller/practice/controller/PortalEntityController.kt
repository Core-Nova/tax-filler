package bg.taxfiller.practice.controller

import bg.taxfiller.practice.dto.PortalEntityPage
import bg.taxfiller.practice.mapper.PortalEntityMapper
import bg.taxfiller.practice.service.PortalEntityService
import bg.taxfiller.security.Principal
import bg.taxfiller.security.authz.Requires
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RestController
import java.util.UUID

/**
 * The entities a portal contact may use (AF27, AF59): the portal's entity switcher and its choice of Home read them.
 * The firm's own `/v1/entities` stays closed to contacts.
 */
@RestController
@RequestMapping
class PortalEntityController(
    private val records: RecordEndpoints,
    private val entities: PortalEntityService,
    private val mapper: PortalEntityMapper,
) {
    @GetMapping("/portal/clients/{id}/entities")
    @Requires("portal.read", resource = "client")
    fun list(
        principal: Principal,
        @PathVariable id: UUID,
    ): PortalEntityPage = PortalEntityPage(entities.listFor(records.mapper.caller(principal), id).map(mapper::map))
}
