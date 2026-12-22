package bg.taxfiller.work

import bg.taxfiller.messaging.ClientStatusChanged
import bg.taxfiller.messaging.DocumentEvents
import bg.taxfiller.messaging.DocumentReceived
import bg.taxfiller.messaging.Event
import bg.taxfiller.messaging.PracticeEvents
import bg.taxfiller.messaging.ProposalSigned
import bg.taxfiller.messaging.SignedEngagement
import bg.taxfiller.work.event.ReturnEventsListener
import bg.taxfiller.work.event.WorkCommandListener
import bg.taxfiller.work.model.RequiredLine
import bg.taxfiller.work.service.ReturnRequestSync
import com.fasterxml.jackson.databind.JsonNode
import org.springframework.beans.factory.annotation.Autowired
import java.time.LocalDate
import java.util.UUID

/** The flags of the individual client's return (AF58-AF60) on, with the AML gate. */
const val RETURN_FLAGS_ON =
    "taxfiller.work.flags.enabled=firm.work,firm.document_requests,portal.return_documents,portal.journey,firm.aml_required"

/**
 * Shared steps of the return tests: filing's case events, filing's required list ([FakeRequiredDocuments]), the sync,
 * a signed proposal and practice's client status. Synthetic data only: random ids and made-up document types.
 */
abstract class ReturnTestBase : WorkTestBase() {
    @Autowired lateinit var returns: ReturnEventsListener

    @Autowired lateinit var required: FakeRequiredDocuments

    @Autowired lateinit var sync: ReturnRequestSync

    @Autowired lateinit var commands: WorkCommandListener

    @Autowired lateinit var deadlines: FakeDeadlineSource

    protected fun event(
        subject: String,
        payload: Map<String, Any?>,
    ): Event = Event(subject, json.writeValueAsBytes(payload), payload["eventId"].toString(), 1)

    protected fun caseEvent(
        caseId: String,
        firm: String?,
        extra: Map<String, Any?> = emptyMap(),
    ): Map<String, Any?> =
        mapOf("eventId" to someone(), "occurredAt" to TEST_NOW.toString(), "caseId" to caseId, "taxYear" to YEAR) +
            (firm?.let { mapOf("firmId" to it) } ?: emptyMap()) + extra

    /** filing announces a firm client's case of [client]; answers the case id. */
    protected fun caseCreated(
        firm: String,
        client: String,
        caseId: String = someone(),
    ): String {
        val payload = caseEvent(caseId, firm, mapOf("firmClientId" to client, "taxpayerId" to someone()))
        returns.onCaseCreated(event("case.created", payload))
        return caseId
    }

    protected fun caseStatus(
        firm: String,
        caseId: String,
        from: String,
        to: String,
    ) = returns.onCaseStatusChanged(
        event("case.status_changed", caseEvent(caseId, firm, mapOf("from" to from, "to" to to, "version" to 3, "actorId" to someone()))),
    )

    /** filing's required list for [caseId]: one line per pair of type and count, available from [from] (null: at once). */
    protected fun requires(
        caseId: String,
        vararg docs: Pair<String, Int>,
        from: LocalDate? = null,
    ) {
        required.byCase[UUID.fromString(caseId)] =
            docs.map { (type, count) ->
                RequiredLine(
                    type,
                    true,
                    count,
                    mapOf("en" to "Document $type"),
                    mapOf("en" to "Why"),
                    mapOf("en" to "Where"),
                    from,
                    "other",
                )
            }
    }

    /** Schedules the sync of [caseId] now (as a case event would). */
    protected fun resync(
        firm: String,
        caseId: String,
    ) = inFirm(firm) { sync.schedule(UUID.fromString(firm), UUID.fromString(caseId)) }

    /** Runs the due syncs. */
    protected fun syncNow() = sync.sweep()

    /** The return request of [caseId] as its firm sees it (`data`), or null. */
    protected fun returnRequest(
        firm: String,
        caseId: String,
    ): JsonNode? =
        inFirm(firm) {
            jdbc
                .sql("select id::text from doc_request where firm_id = cast(? as uuid) and data ->> 'caseId' = ?")
                .params(firm, caseId)
                .query(String::class.java)
                .optional()
                .orElse(null)
        }?.let { id -> get("requests/$id", partner(firm)).body }

    protected fun lineOf(
        request: JsonNode,
        docType: String,
        copy: Int = 1,
    ): JsonNode = request["data"]["items"].first { it.path("docType").asText() == docType && it.path("copy").asInt() == copy }

    /** document-service: a file arrived for [itemId]. */
    protected fun upload(
        firm: String,
        client: String,
        itemId: String,
    ): String {
        val documentId = UUID.randomUUID()
        val received =
            DocumentReceived(
                UUID.randomUUID(),
                TEST_NOW,
                UUID.fromString(firm),
                null,
                documentId,
                UUID.fromString(itemId),
                UUID.fromString(client),
            )
        commands.onDocumentReceived(Event(DocumentEvents.RECEIVED, json.writeValueAsBytes(received), received.eventId.toString(), 1))
        return documentId.toString()
    }

    /** practice: the fee agreement of [client] was signed with a personal return engagement for [YEAR]. */
    protected fun signed(
        firm: String,
        client: String,
        serviceKey: String = "personal_return",
    ) {
        val engagement = SignedEngagement(UUID.randomUUID(), UUID.randomUUID(), serviceKey, YEAR.toString())
        val event =
            ProposalSigned(
                UUID.randomUUID(),
                TEST_NOW,
                UUID.fromString(firm),
                null,
                UUID.randomUUID(),
                UUID.fromString(client),
                listOf(engagement),
            )
        practice.onProposalSigned(Event(PracticeEvents.PROPOSAL_SIGNED, json.writeValueAsBytes(event), event.eventId.toString(), 1))
    }

    /** practice: [client] moved from [from] to [to]. */
    protected fun clientStatus(
        firm: String,
        client: String,
        from: String,
        to: String,
    ) {
        val event = ClientStatusChanged(UUID.randomUUID(), TEST_NOW, UUID.fromString(firm), null, UUID.fromString(client), from, to)
        returns.onClientStatusChanged(
            Event(PracticeEvents.CLIENT_STATUS_CHANGED, json.writeValueAsBytes(event), event.eventId.toString(), 1),
        )
    }

    /** The jobs of [client] as the firm sees them (`data` and `status`). */
    protected fun jobsOf(
        firm: String,
        client: String,
    ): List<JsonNode> = get("jobs?client=$client", partner(firm)).body!!["items"].toList()

    protected fun notices(
        key: String,
        field: String,
        value: String,
    ): List<JsonNode> = outboxWhere("notify.requested", "eventKey", key).filter { it["refs"][field]?.asText() == value }

    protected fun lineChanges(requestId: String): List<JsonNode> = outboxWhere("work.request.item_changed.v1", "requestId", requestId)

    companion object {
        const val YEAR = 2026
    }
}
