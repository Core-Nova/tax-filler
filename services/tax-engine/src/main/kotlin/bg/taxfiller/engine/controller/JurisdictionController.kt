package bg.taxfiller.engine.controller

import bg.taxfiller.engine.dto.JurisdictionsResponse
import bg.taxfiller.engine.mapper.RegistryMapper
import bg.taxfiller.engine.model.EngineAccess
import bg.taxfiller.engine.service.JurisdictionService
import bg.taxfiller.security.Principal
import bg.taxfiller.security.authz.NoPermission
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.RestController

/**
 * `GET /v1/jurisdictions` (CY07): the jurisdictions the caller may see, open or closed, with their currency, languages
 * and deadline, and the default (the newest open year of the default country). A country whose flag
 * `jurisdiction.<cc>_enabled` is off for the caller is left out. Rule pack data only: no permission.
 */
@RestController
class JurisdictionController(
    private val service: JurisdictionService,
) {
    @GetMapping("/jurisdictions")
    @NoPermission(EngineAccess.RULE_PACK)
    fun jurisdictions(principal: Principal): JurisdictionsResponse = RegistryMapper.jurisdictions(service.jurisdictions(principal))
}
