package bg.taxfiller.engine.controller

import bg.taxfiller.engine.PackUi
import bg.taxfiller.engine.RulePacks
import bg.taxfiller.engine.dto.PackUiResponse
import bg.taxfiller.engine.model.EngineAccess
import bg.taxfiller.security.Principal
import bg.taxfiller.security.authz.NoPermission
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.RestController

/**
 * The country wording of the screens (CY18): the `ui` messages of a jurisdiction's pack, so the client names the tax
 * authority, the personal number and the forms of the country it shows. Rule pack data only: no permission.
 */
@RestController
class PackUiController(
    private val packs: RulePacks,
) {
    @GetMapping("/{country}/{year}/ui")
    @NoPermission(EngineAccess.RULE_PACK)
    fun ui(
        @PathVariable country: String,
        @PathVariable year: Int,
        @Suppress("UNUSED_PARAMETER") principal: Principal,
    ): PackUiResponse {
        val key = packs.key(country, year)
        val pack = packs.jurisdictionPack(key)
        return PackUiResponse(
            country = key.country.value,
            taxYear = key.taxYear,
            packVersion = pack.header.version,
            messages = PackUi.parse(pack.read(PackUi.FILE)),
        )
    }
}
