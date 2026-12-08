package bg.taxfiller.work.mapper

import bg.taxfiller.records.RecordEnvelope
import bg.taxfiller.records.RecordPage
import bg.taxfiller.security.Principal
import bg.taxfiller.web.NotFoundException
import bg.taxfiller.work.dto.BulkItemResult
import bg.taxfiller.work.dto.BulkResult
import bg.taxfiller.work.dto.ChecklistDto
import bg.taxfiller.work.dto.ChecklistInput
import bg.taxfiller.work.dto.ChecklistItem
import bg.taxfiller.work.model.BulkOutcome
import bg.taxfiller.work.model.Caller
import bg.taxfiller.work.model.ChecklistStep
import bg.taxfiller.work.model.ChecklistView
import bg.taxfiller.work.model.RecordFilters
import bg.taxfiller.work.model.RecordPageView
import bg.taxfiller.work.model.RecordQuery
import bg.taxfiller.work.model.RecordView
import com.fasterxml.jackson.databind.ObjectMapper
import com.fasterxml.jackson.databind.node.ObjectNode
import java.util.UUID

/** Search, sort and page of a list request. */
data class PageParams(
    val q: String? = null,
    val sort: String? = null,
    val limit: Int? = null,
    val cursor: String? = null,
)

/** Model ↔ DTO of the record endpoints: envelopes, pages, checklists, the caller and the request bodies. */
class RecordDtoMapper(
    private val json: ObjectMapper,
) {
    /** The caller in their active firm; a token without one has no firm records (404). */
    fun caller(principal: Principal): Caller {
        val firm = principal.ws?.let { runCatching { UUID.fromString(it) }.getOrNull() } ?: throw NotFoundException()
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
        status: String?,
        filters: RecordFilters,
        page: PageParams,
    ): RecordQuery = RecordQuery(status, filters, page.q, page.sort, page.limit ?: RecordQuery.DEFAULT_LIMIT, page.cursor)

    fun bulk(outcomes: List<BulkOutcome>): BulkResult = BulkResult(outcomes.map { BulkItemResult(it.id, it.code == null, it.code) })

    fun checklist(view: ChecklistView): ChecklistDto =
        ChecklistDto(
            view.checklist.jobId,
            view.checklist.version,
            view.checklist.steps.map { ChecklistItem(it.text, it.done, it.doneBy, it.doneAt) },
            view.lock,
        )

    /** The steps a caller sends: text and whether it is done (who and when are the server's). */
    fun steps(input: ChecklistInput): List<ChecklistStep> = input.items.orEmpty().map { ChecklistStep(it.text!!.trim(), it.done!!) }

    companion object {
        /** The path segment of each record type. */
        val PATHS =
            mapOf(
                "job" to "jobs",
                "task" to "tasks",
                "request" to "requests",
                "meeting" to "meetings",
                "slot" to "slots",
                "nra_letter" to "nra-letters",
                "approval" to "approvals",
            )
    }
}
