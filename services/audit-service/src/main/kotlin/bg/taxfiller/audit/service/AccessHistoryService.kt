package bg.taxfiller.audit.service

import bg.taxfiller.audit.mapper.AccessCursorCodec
import bg.taxfiller.audit.mapper.DecisionEntityMapper
import bg.taxfiller.audit.model.AccessCursor
import bg.taxfiller.audit.model.AccessPage
import bg.taxfiller.audit.repository.AccessQuery
import bg.taxfiller.audit.repository.DecisionAccessReader
import bg.taxfiller.web.ProblemException
import org.springframework.http.HttpStatus
import java.util.UUID

/**
 * "Who saw my data": records about the caller (`subject` or `owner` = token `sub`) made by someone else: a delegate
 * acting for them, a staff member or a service on their data. Their own actions are left out, newest first. The permission check
 * (`audit.read.own` on the caller's own account) runs before this.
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
        val after = cursor?.let { AccessCursorCodec.decode(it) ?: throw bad("invalid_cursor") }
        val rows = reader.actedOnBySomeoneElse(AccessQuery(subject, after?.time, after?.decisionId?.let(UUID::fromString), size + 1))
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
    }
}
