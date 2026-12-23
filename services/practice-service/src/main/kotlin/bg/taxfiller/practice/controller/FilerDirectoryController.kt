package bg.taxfiller.practice.controller

import bg.taxfiller.practice.dto.FilingAuthorityResponse
import bg.taxfiller.practice.service.FilingAuthorityService
import bg.taxfiller.security.Scopes
import bg.taxfiller.security.authz.NoPermission
import bg.taxfiller.security.authz.ServiceCall
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.RequestParam
import org.springframework.web.bind.annotation.RestController
import java.util.UUID

/**
 * For work-service only (AF33, P06): who may file for an entity, asked before a job of it is marked filed. The firm is
 * in the query because there is no member token; ids only. Not routed by the gateway.
 */
@RestController
class FilerDirectoryController(
    private val authority: FilingAuthorityService,
) {
    @GetMapping("/internal/entities/{id}/filing-authority")
    @NoPermission("services only: a client-credentials token with the scope filers:read")
    @ServiceCall(scope = Scopes.FILERS_READ)
    fun get(
        @PathVariable id: UUID,
        @RequestParam firmId: UUID,
        @RequestParam(defaultValue = "nra") authority: String,
    ): FilingAuthorityResponse = FilingAuthorityResponse.of(this.authority.forFirm(firmId, id, authority))
}
