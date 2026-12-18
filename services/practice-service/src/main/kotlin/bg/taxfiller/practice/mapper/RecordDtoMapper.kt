package bg.taxfiller.practice.mapper

import bg.taxfiller.practice.dto.BulkItemResult
import bg.taxfiller.practice.dto.BulkResult
import bg.taxfiller.practice.model.BulkOutcome
import bg.taxfiller.practice.model.Caller
import bg.taxfiller.practice.model.RecordPageView
import bg.taxfiller.practice.model.RecordQuery
import bg.taxfiller.practice.model.RecordView
import bg.taxfiller.records.RecordEnvelope
import bg.taxfiller.records.RecordPage
import bg.taxfiller.security.FirmClaims
import bg.taxfiller.security.Principal
import bg.taxfiller.web.NotFoundException
import com.fasterxml.jackson.databind.ObjectMapper
import com.fasterxml.jackson.databind.node.ObjectNode
import java.util.UUID

/** Model ↔ DTO of the record endpoints: envelopes, pages, the caller and the request bodies. */
class RecordDtoMapper(
    private val json: ObjectMapper,
) {
    /** The caller in their active firm; a token without one has no firm records (404). */
    fun caller(principal: Principal): Caller {
        val firm = FirmClaims.firmOrNull(principal) ?: throw NotFoundException()
        return Caller(principal, firm)
    }

    fun <D> envelope(
        view: RecordView,
        dataClass: Class<D>,
    ): RecordEnvelope<D> {
        val record = view.record
        val path = "/v1/${PATHS.getValue(view.type)}/${record.id}"
        return RecordEnvelope(
            id = record.id,
            type = view.type,
            version = record.version,
            firmId = record.firmId,
            data = json.treeToValue(record.data, dataClass),
            status = view.status,
            actions = view.actions,
            lock = view.lock,
            links = mapOf("self" to path, "history" to "$path/history"),
            createdAt = record.createdAt,
            updatedAt = record.updatedAt,
        )
    }

    fun <D> page(
        page: RecordPageView,
        dataClass: Class<D>,
    ): RecordPage<D> = RecordPage(page.items.map { envelope(it, dataClass) }, page.nextCursor, page.counts)

    /** A request body as the `data` tree the service stores (nulls left out by the DTO's `NON_NULL`). */
    fun data(body: Any): ObjectNode = json.valueToTree(body)

    /** The request body as sent, for the hash of its `Idempotency-Key`. */
    fun requestText(body: Any): String = json.writeValueAsString(body)

    fun query(
        status: String? = null,
        client: UUID? = null,
        entity: UUID? = null,
        assignee: UUID? = null,
        page: PageParams,
    ): RecordQuery =
        RecordQuery(status, client, entity, assignee?.toString(), page.q, page.sort, page.limit ?: RecordQuery.DEFAULT_LIMIT, page.cursor)

    /** A register's list: [holder] (a KEP's holder) and [expiringWithin] days, besides the usual filters. */
    fun registerQuery(
        base: RecordQuery,
        holder: UUID? = null,
        expiringWithin: Int? = null,
    ): RecordQuery = base.copy(holder = holder?.toString(), expiringWithin = expiringWithin)

    fun bulk(outcomes: List<BulkOutcome>): BulkResult = BulkResult(outcomes.map { BulkItemResult(it.id, it.code == null, it.code) })

    companion object {
        /** The path segment of each record type. */
        val PATHS =
            mapOf(
                "client" to "clients",
                "entity" to "entities",
                "contact" to "contacts",
                "fact" to "facts",
                "assignment" to "assignments",
                "service" to "services",
                "engagement" to "engagements",
                "proposal" to "proposals",
                "poa" to "poas",
                "kep" to "keps",
                "intake_form" to "intake-forms",
                "portal_access" to "portal-access",
                "lead" to "leads",
                "related_person" to "related-people",
            )
    }
}

/** Search, sort and page of a list request. */
data class PageParams(
    val q: String? = null,
    val sort: String? = null,
    val limit: Int? = null,
    val cursor: String? = null,
)
