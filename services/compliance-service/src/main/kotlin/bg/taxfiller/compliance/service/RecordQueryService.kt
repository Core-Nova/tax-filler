package bg.taxfiller.compliance.service

import bg.taxfiller.compliance.model.Caller
import bg.taxfiller.compliance.model.CompliancePermissions
import bg.taxfiller.compliance.model.RecordKind
import bg.taxfiller.compliance.model.RecordPageView
import bg.taxfiller.compliance.model.RecordQuery
import bg.taxfiller.compliance.model.RecordView
import bg.taxfiller.compliance.model.RiskRatings
import bg.taxfiller.compliance.model.ValidationFailedException
import bg.taxfiller.compliance.repository.ListFilter
import bg.taxfiller.records.HistoryPage
import bg.taxfiller.records.RecordRef
import bg.taxfiller.web.NotFoundException
import java.util.Base64
import java.util.UUID

/**
 * Reads compliance records: firm-scoped pages with counts per status on the first page, single records and their
 * history. A list leaves out the records of restricted clients the caller is not assigned to, unless their role holds
 * `client.restricted.read`; a single record was already decided by the check before the handler (404 when hidden).
 * `q` is an owner's whole name or identifier, matched through its keyed index (owners are sealed). Lists page by
 * offset for now (an opaque cursor), so a page can repeat or skip a row that moved meanwhile.
 */
class RecordQueryService(
    private val store: RecordStore,
    private val transactions: FirmTransactions,
    private val views: RecordViews,
) {
    fun list(
        kind: RecordKind,
        caller: Caller,
        query: RecordQuery,
    ): RecordPageView {
        val checked = checked(kind, query)
        val offset = offsetOf(checked.cursor)
        val index = checked.q?.let { views.sealed.textIndexes(it) }
        val filter = ListFilter(checked, offset, caller.sub, caller.may(CompliancePermissions.CLIENT_RESTRICTED_READ), index)
        return transactions.inFirm(caller.firmId) {
            val rows = store.reader.page(kind.table, caller.firmId, filter)
            val items = rows.take(checked.limit).map(store.rows::toModel)
            val next = if (rows.size > checked.limit) cursorOf(offset + checked.limit) else null
            val counts = if (offset == 0) store.reader.counts(kind.table, caller.firmId, filter) else null
            RecordPageView(views.views(kind, caller, items), next, counts)
        }
    }

    fun get(
        kind: RecordKind,
        caller: Caller,
        id: UUID,
    ): RecordView =
        transactions.inFirm(caller.firmId) {
            val record = store.reader.find(kind.table, caller.firmId, id)?.let(store.rows::toModel) ?: throw NotFoundException()
            views.view(kind, caller, record)
        }

    fun history(
        kind: RecordKind,
        caller: Caller,
        id: UUID,
        page: RecordQuery,
    ): HistoryPage {
        val limit = checkedLimit(page.limit)
        return transactions.inFirm(caller.firmId) { store.activity.page(RecordRef(caller.firmId, kind.type, id), page.cursor, limit) }
    }

    private fun checked(
        kind: RecordKind,
        query: RecordQuery,
    ): RecordQuery {
        checkedLimit(query.limit)
        val sortKey = query.sort?.removePrefix("-")
        if (sortKey != null && sortKey !in RecordQuery.SORT_KEYS) throw ValidationFailedException(SORT, "unknown")
        if (query.status != null && query.status !in kind.machine.statuses) throw ValidationFailedException(STATUS, "unknown")
        if (query.filters.rating != null && query.filters.rating !in RiskRatings.ALL) throw ValidationFailedException(RATING, "unknown")
        val text = query.q?.trim()?.takeIf { it.isNotEmpty() }
        if (text != null && text.length > MAX_TEXT) throw ValidationFailedException(Q, "too_long")
        return query.copy(q = text)
    }

    private fun checkedLimit(limit: Int): Int {
        if (limit !in 1..RecordQuery.MAX_LIMIT) throw ValidationFailedException(LIMIT, "out_of_range")
        return limit
    }

    private fun offsetOf(cursor: String?): Int {
        if (cursor == null) return 0
        val decoded = runCatching { String(Base64.getUrlDecoder().decode(cursor)) }.getOrNull()
        val offset = decoded?.removePrefix(CURSOR_PREFIX)?.toIntOrNull()
        if (decoded == null || !decoded.startsWith(CURSOR_PREFIX) || offset == null || offset < 0) {
            throw ValidationFailedException(CURSOR, "invalid")
        }
        return offset
    }

    private fun cursorOf(offset: Int): String =
        Base64.getUrlEncoder().withoutPadding().encodeToString("$CURSOR_PREFIX$offset".toByteArray())

    private companion object {
        const val CURSOR_PREFIX = "o:"
        const val MAX_TEXT = 200
        const val SORT = "sort"
        const val STATUS = "status"
        const val RATING = "rating"
        const val Q = "q"
        const val LIMIT = "limit"
        const val CURSOR = "cursor"
    }
}
