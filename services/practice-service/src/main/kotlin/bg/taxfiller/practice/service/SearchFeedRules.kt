package bg.taxfiller.practice.service

import bg.taxfiller.practice.event.PracticeEventRecorder
import bg.taxfiller.practice.event.SearchDocFacts
import bg.taxfiller.practice.model.RecordChange
import bg.taxfiller.practice.model.StoredRecord

/**
 * Wraps the rules of a searchable record type (client group, entity, contact) and tells the search feed (AX12) what it
 * is called, in the transaction of the change: upserted on create and when the name or status changed, removed on
 * delete. The label is `data.name` as practice shows it; nothing else of the record (contact details, register
 * numbers, notes) leaves the service.
 */
class SearchFeedRules(
    private val inner: RecordRules,
    private val docType: String,
    private val events: PracticeEventRecorder,
) : RecordRules by inner {
    override fun saved(change: RecordChange) {
        inner.saved(change)
        val before = change.before
        val after = change.after
        when {
            after == null -> before?.let { events.searchDocRemoved(it.firmId, change.caller.actorId, facts(it)) }
            before == null || nameOf(before) != nameOf(after) || before.status != after.status ->
                events.searchDocUpserted(after.firmId, change.caller.actorId, facts(after))
        }
    }

    private fun facts(record: StoredRecord) = SearchDocFacts(docType, record.id, record.clientId, record.status, nameOf(record))

    private fun nameOf(record: StoredRecord): String? =
        record.data
            .path("name")
            .takeIf { it.isTextual }
            ?.asText()
}
