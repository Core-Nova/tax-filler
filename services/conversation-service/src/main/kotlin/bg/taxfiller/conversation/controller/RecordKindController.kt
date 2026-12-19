package bg.taxfiller.conversation.controller

import bg.taxfiller.conversation.service.RecordKindCatalogue
import bg.taxfiller.records.RecordKindsPage
import bg.taxfiller.security.authz.Requires
import bg.taxfiller.security.authz.ResourceTypes
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.RestController

/** The record kinds' lifecycles (AF52): statuses, moves and automatic moves, for any member of the active firm. */
@RestController
class RecordKindController(
    private val catalogue: RecordKindCatalogue,
) {
    @GetMapping("/record-kinds")
    @Requires("firm.read", resource = ResourceTypes.ACTIVE_FIRM)
    fun kinds(): RecordKindsPage = RecordKindsPage(catalogue.lifecycles())
}
