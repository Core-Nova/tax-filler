package bg.taxfiller.billing.event

import bg.taxfiller.billing.model.StatementImportedEvent
import bg.taxfiller.billing.service.StatementImportService
import bg.taxfiller.messaging.Event
import com.fasterxml.jackson.databind.DeserializationFeature
import com.fasterxml.jackson.databind.ObjectMapper

/**
 * document-service's `document.statement_imported` (schemaVersion 1) into the firm's own imported statements (AF41c).
 * Read tolerantly: unknown fields (an additive change of the payload) are ignored; a later breaking version comes with
 * an upcaster in the consumer (libs/messaging `Upcasters`). A payload that cannot be read throws, so the consumer
 * retries and finally gives up with a log line naming the subject only.
 */
class StatementEventsListener(
    private val imports: StatementImportService,
    json: ObjectMapper,
) {
    private val reader = json.readerFor(StatementImportedEvent::class.java).without(DeserializationFeature.FAIL_ON_UNKNOWN_PROPERTIES)

    fun onStatementImported(event: Event) {
        imports.imported(reader.readValue(event.data))
    }
}
