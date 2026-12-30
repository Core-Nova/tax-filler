package bg.taxfiller.compliance.mapper

import bg.taxfiller.compliance.dto.AmlFileData
import bg.taxfiller.compliance.dto.AmlRoundList
import bg.taxfiller.compliance.dto.AmlRoundView
import bg.taxfiller.compliance.model.AmlRound
import bg.taxfiller.compliance.model.Caller
import bg.taxfiller.compliance.model.RecordFilters
import bg.taxfiller.compliance.model.RecordPageView
import bg.taxfiller.compliance.model.RecordQuery
import bg.taxfiller.compliance.model.RecordView
import bg.taxfiller.records.RecordEnvelope
import bg.taxfiller.records.RecordPage
import bg.taxfiller.security.FirmClaims
import bg.taxfiller.security.Principal
import bg.taxfiller.web.NotFoundException
import com.fasterxml.jackson.databind.ObjectMapper
import com.fasterxml.jackson.databind.node.ObjectNode

/** Search, sort and page of a list request. */
data class PageParams(
    val q: String? = null,
    val sort: String? = null,
    val limit: Int? = null,
    val cursor: String? = null,
)

/** Model ↔ DTO of the record endpoints: envelopes, pages, the caller and the request bodies. */
class RecordDtoMapper(
    private val json: ObjectMapper,
) {
    /** The caller in their active firm; a token without one has no firm records (404). */
    fun caller(principal: Principal): Caller {
        val firm = FirmClaims.firmOrNull(principal) ?: throw NotFoundException()
        return Caller(principal, firm)
    }

    /** The envelope of [view] with `data` as [dataClass]: sealed fields opened, server index fields left out. */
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

    fun rounds(rounds: List<AmlRound>): AmlRoundList =
        AmlRoundList(rounds.map { AmlRoundView(it.round, it.closedAt, it.closedBy, json.treeToValue(it.data, AmlFileData::class.java)) })

    /** A request body as a JSON tree (nulls left out by the DTO's `NON_NULL`). */
    fun data(body: Any): ObjectNode = json.valueToTree(body)

    /** The request body as sent, for the hash of its `Idempotency-Key`. */
    fun requestText(body: Any): String = json.writeValueAsString(body)

    fun query(
        status: String?,
        filters: RecordFilters,
        page: PageParams,
    ): RecordQuery = RecordQuery(status, filters, page.q, page.sort, page.limit ?: RecordQuery.DEFAULT_LIMIT, page.cursor)

    companion object {
        /** The path segment of each record type. */
        val PATHS = mapOf("aml_file" to "aml-files")
    }
}
