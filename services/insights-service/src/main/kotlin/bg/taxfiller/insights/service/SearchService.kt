package bg.taxfiller.insights.service

import bg.taxfiller.insights.model.BadInputException
import bg.taxfiller.insights.model.SearchQuery
import bg.taxfiller.insights.model.SearchResult
import bg.taxfiller.insights.repository.SearchRepository
import bg.taxfiller.security.Principal
import bg.taxfiller.security.authz.Permission

/**
 * `GET /v1/search` (`client.read`): the best matches of `q` in the search index, for the clients the caller may see
 * (a restricted client they are not assigned to never matches, unless their role holds `client.restricted.read`).
 * `q` is 2 to 200 characters after trimming (`query_too_short`, `query_too_long`); `type` narrows the result types
 * (an unknown one is `invalid_type`); `limit` is 1 to 50, 20 by default (`invalid_limit`).
 */
class SearchService(
    private val index: SearchRepository,
    private val transactions: FirmTransactions,
    private val permissions: FirmPermissions,
) {
    fun search(
        principal: Principal,
        q: String?,
        types: List<String>?,
        limit: Int?,
    ): List<SearchResult> {
        val firm = firmOf(principal)
        val text = q?.trim().orEmpty()
        if (text.length < MIN_QUERY) throw BadInputException("query_too_short")
        if (text.length > MAX_QUERY) throw BadInputException("query_too_long")
        val wanted =
            types
                .orEmpty()
                .flatMap { it.split(',') }
                .map { it.trim() }
                .filter { it.isNotEmpty() }
                .distinct()
        if (wanted.any { it !in TYPES }) throw BadInputException("invalid_type")
        val size = limit ?: DEFAULT_LIMIT
        if (size !in 1..MAX_LIMIT) throw BadInputException("invalid_limit")
        val query =
            SearchQuery(
                firm,
                principal.subject,
                permissions.roleHolds(principal, Permission.CLIENT_RESTRICTED_READ),
                text,
                wanted.ifEmpty { TYPES },
                size,
            )
        return transactions.inFirm(firm) { index.search(query) }
    }

    private companion object {
        const val MIN_QUERY = 2
        const val MAX_QUERY = 200
        const val DEFAULT_LIMIT = 20
        const val MAX_LIMIT = 50
        val TYPES = listOf("client", "entity", "person", "job", "file", "invoice", "thread")
    }
}
