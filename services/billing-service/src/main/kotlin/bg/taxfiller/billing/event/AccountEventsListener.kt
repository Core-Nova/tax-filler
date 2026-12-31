package bg.taxfiller.billing.event

import bg.taxfiller.billing.service.PlanErasureService
import bg.taxfiller.messaging.Event
import com.fasterxml.jackson.databind.ObjectMapper
import org.slf4j.LoggerFactory
import java.util.UUID

/**
 * identity's `user.deleted` (M14, durable `billing-user-deleted`): erases the plan data of that account (V42). A
 * malformed message is dropped; a database error throws, so it is delivered again. The erasure is idempotent.
 */
class AccountEventsListener(
    private val erasure: PlanErasureService,
    private val json: ObjectMapper,
) {
    fun onDeleted(event: Event) {
        val userId = runCatching { UUID.fromString(json.readTree(event.data)["userId"].asText()) }.getOrNull()
        if (userId == null) {
            log.warn("dropped a malformed user.deleted event deliveries={}", event.deliveries)
            return
        }
        erasure.erase(userId)
    }

    private companion object {
        val log = LoggerFactory.getLogger(AccountEventsListener::class.java)
    }
}
