package bg.taxfiller.practice.controller

import bg.taxfiller.practice.dto.FilingAuthorityResponse
import bg.taxfiller.practice.service.FilingAuthorityService
import bg.taxfiller.security.Principal
import bg.taxfiller.security.authz.Requires
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RequestParam
import org.springframework.web.bind.annotation.RestController
import java.util.UUID

/**
 * Who may file for an entity at an authority today (`/v1/entities/{id}/filing-authority`, AF33, flag `firm.authorities`):
 * derived from the register of powers of attorney. Read with `client.read` on the entity (a restricted client is 404).
 */
@RestController
@RequestMapping("/entities")
class FilingAuthorityController(
    private val authority: FilingAuthorityService,
    private val records: RecordEndpoints,
) {
    @GetMapping("/{id}/filing-authority")
    @Requires("client.read", resource = "entity")
    fun get(
        principal: Principal,
        @PathVariable id: UUID,
        @RequestParam(defaultValue = "nra") authority: String,
    ): FilingAuthorityResponse = FilingAuthorityResponse.of(this.authority.of(records.mapper.caller(principal), id, authority))
}
