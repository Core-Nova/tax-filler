package bg.taxfiller.audit.service

import bg.taxfiller.audit.entity.DecisionRecordEntity
import bg.taxfiller.audit.mapper.AccessCursorCodec
import bg.taxfiller.audit.mapper.DecisionEntityMapper
import bg.taxfiller.audit.model.AccessCursor
import bg.taxfiller.audit.model.AccessPage
import bg.taxfiller.audit.model.TaxpayerView
import bg.taxfiller.audit.repository.AccessExclusion
import bg.taxfiller.audit.repository.AccessQuery
import bg.taxfiller.audit.repository.DecisionAccessReader
import bg.taxfiller.audit.repository.FirmAccessFilters
import bg.taxfiller.audit.repository.FirmAccessQuery
import bg.taxfiller.audit.repository.StaffActionQuery
import bg.taxfiller.web.ProblemException
import org.springframework.http.HttpStatus
import java.time.Instant
import java.util.UUID

/** AF04: the firm log's filters as the caller typed them (all optional). */
data class FirmFilterRequest(
    val actorId: String? = null,
    val permission: String? = null,
    val result: String? = null,
    val from: String? = null,
    val to: String? = null,
)

/** The page asked for: the opaque cursor and the size, as the caller typed them. */
data class PageRequest(
    val cursor: String?,
    val limit: String?,
)

/**
 * "Who saw my data": records about the caller (`subject` or `owner` = token `sub`) made by someone else: a delegate
 * acting for them, a staff member or a service on their data. Their own actions are left out, newest first. The permission check
 * (`audit.read.own` on the caller's own account) runs before this. A firm's anti-money-laundering records are never
 * listed here (V22, [TaxpayerView]); they stay in the firm's own log.
 *
 * A firm's access log (AX11): every record about the firm's records (`firmId` = the caller's active firm), by members,
 * portal contacts, staff and services, refusals included, newest first. The check (`audit.read.firm` on the active
 * firm, partners only) runs before this. AF28: optionally only the records of one client group (`clientId`), "who opened
 * which client". AF04: and by who acted, the permission, the result and a time range.
 */
class AccessHistoryService(
    private val reader: DecisionAccessReader,
    private val mapper: DecisionEntityMapper,
) {
    fun forSubject(
        subject: String,
        cursor: String?,
        limit: String?,
    ): AccessPage {
        val size = limitOf(limit)
        val after = cursorOf(cursor)
        val query = AccessQuery(subject, after?.time, after?.decisionId?.let(UUID::fromString), size + 1, TAXPAYER_EXCLUSION)
        return pageOf(reader.actedOnBySomeoneElse(query), size)
    }

    fun forFirm(
        firmId: String,
        page: PageRequest,
        clientId: String? = null,
        filters: FirmFilterRequest = FirmFilterRequest(),
    ): AccessPage {
        val size = limitOf(page.limit)
        val after = cursorOf(page.cursor)
        val client = clientId?.let(::clientOf)
        val query = FirmAccessQuery(firmId, after?.time, after?.decisionId?.let(UUID::fromString), size + 1, client, filtersOf(filters))
        return pageOf(reader.inFirm(query), size)
    }

    /**
     * AF04: the firm log's filters as typed: an actor id and a permission key are matched as typed (at most 100
     * characters, else 400 `invalid_filter`), the result is `allow` or `deny` (`invalid_result`), and the times are
     * ISO-8601 instants with `to` after `from` (`invalid_period`).
     */
    private fun filtersOf(request: FirmFilterRequest): FirmAccessFilters {
        val result = request.result?.takeIf { it.isNotBlank() }
        if (result != null && result !in RESULTS) throw bad("invalid_result")
        val from = instantOf(request.from)
        val to = instantOf(request.to)
        if (from != null && to != null && !to.isAfter(from)) throw bad("invalid_period")
        return FirmAccessFilters(textOf(request.actorId), textOf(request.permission), result, from, to)
    }

    private fun textOf(value: String?): String? {
        val text = value?.takeIf { it.isNotBlank() } ?: return null
        if (text.length > MAX_FILTER) throw bad("invalid_filter")
        return text
    }

    private fun instantOf(value: String?): Instant? {
        val text = value?.takeIf { it.isNotBlank() } ?: return null
        return runCatching { Instant.parse(text) }.getOrNull() ?: throw bad("invalid_period")
    }

    /**
     * What staff did (X18): every record allowed to a staff bundle, newest first; optionally only one staff member's
     * (`staffId`) or one permission's. The check (`audit.read.all`, ADMIN) runs before this. Ids are matched as typed:
     * they are opaque, never shown back except as the stored value.
     */
    fun forStaff(
        page: PageRequest,
        staffId: String? = null,
        permission: String? = null,
    ): AccessPage {
        val size = limitOf(page.limit)
        val after = cursorOf(page.cursor)
        val query =
            StaffActionQuery(
                after?.time,
                after?.decisionId?.let(UUID::fromString),
                size + 1,
                staffId?.takeIf { it.length <= MAX_FILTER },
                permission?.takeIf { it.length <= MAX_FILTER },
            )
        return pageOf(reader.staffActions(query), size)
    }

    /** A client filter must be a UUID (records carry nothing else); 400 `invalid_client` otherwise. */
    private fun clientOf(text: String): String =
        runCatching { UUID.fromString(text).toString() }.getOrNull()?.takeIf { it.equals(text, ignoreCase = true) }
            ?: throw bad("invalid_client")

    private fun cursorOf(text: String?): AccessCursor? = text?.let { AccessCursorCodec.decode(it) ?: throw bad("invalid_cursor") }

    /** [rows] holds one more than [size] when there is a next page. */
    private fun pageOf(
        rows: List<DecisionRecordEntity>,
        size: Int,
    ): AccessPage {
        val items = rows.take(size).map(mapper::toAccessEntry)
        val next = if (rows.size > size) items.last().let { AccessCursor(it.time, it.decisionId) } else null
        return AccessPage(items, next)
    }

    private fun limitOf(text: String?): Int {
        if (text == null) return DEFAULT_LIMIT
        val value = text.toIntOrNull() ?: throw bad("invalid_limit")
        if (value !in 1..MAX_LIMIT) throw bad("invalid_limit")
        return value
    }

    private fun bad(code: String) = ProblemException(HttpStatus.BAD_REQUEST, code, "Invalid request")

    companion object {
        const val DEFAULT_LIMIT = 20
        const val MAX_LIMIT = 100
        private const val MAX_FILTER = 100
        private val RESULTS = setOf("allow", "deny")

        /** V22: the firm's anti-money-laundering work never reaches the person's own view (ЗМИП чл. 80 `[verify]`). */
        val TAXPAYER_EXCLUSION =
            AccessExclusion(TaxpayerView.HIDDEN_SERVICES, TaxpayerView.HIDDEN_PERMISSIONS, TaxpayerView.HIDDEN_RESOURCE_TYPES)
    }
}
