package bg.taxfiller.filing.model

import bg.taxfiller.security.authz.SlotFacts
import java.util.UUID

/**
 * A workspace's client slots for one season (AC08, billing-service), read when a custodian opens a managed taxpayer's
 * case (AC06): the decision's `slotAvailable` condition needs them. Null means billing gave no answer it may use (its
 * flag off, the caller refused): the decision then refuses with `slot_limit_reached`, as the catalogue says for missing
 * facts. An unreachable billing-service is [SlotsUnavailableException], so nothing is opened and the call can be repeated.
 */
fun interface SlotFactsSource {
    fun facts(
        workspaceId: UUID,
        season: Int,
        taxpayerId: UUID,
        bearerToken: String,
    ): SlotFacts?
}

/** billing-service did not answer (network, timeout, 5xx). */
class SlotsUnavailableException(
    cause: Throwable? = null,
) : RuntimeException("slots unavailable", cause)
