package bg.taxfiller.accounting.controller

import bg.taxfiller.accounting.model.FeatureFlags
import bg.taxfiller.accounting.service.RecordKindCatalogue
import bg.taxfiller.records.RecordKindsPage
import bg.taxfiller.security.FirmClaims
import bg.taxfiller.security.Principal
import bg.taxfiller.security.authz.Requires
import bg.taxfiller.security.authz.ResourceTypes
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.RestController

/** The record kinds' lifecycles (AF52): statuses, moves and automatic moves, for any member of the active firm. */
@RestController
class RecordKindController(
    private val catalogue: RecordKindCatalogue,
    private val flags: FeatureFlags,
) {
    @GetMapping("/record-kinds")
    @Requires("firm.read", resource = ResourceTypes.ACTIVE_FIRM)
    fun kinds(principal: Principal): RecordKindsPage =
        RecordKindsPage(
            catalogue.lifecycles(
                payroll = on(FeatureFlags.PAYROLL, principal),
                books = on(FeatureFlags.BOOKKEEPING, principal),
                corporate = on(FeatureFlags.CORPORATE, principal),
            ),
        )

    private fun on(
        flag: String,
        principal: Principal,
    ) = flags.enabled(flag, FirmClaims.firmClaim(principal), principal.wsRoles)
}
