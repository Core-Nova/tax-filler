package bg.taxfiller.insights.repository

import bg.taxfiller.insights.model.SearchQuery
import bg.taxfiller.insights.model.SearchResult
import org.springframework.jdbc.core.simple.JdbcClient
import java.util.UUID

/**
 * [SearchRepository] in PostgreSQL (design: full text with `unaccent` and trigram before any search cluster). The query
 * is lower-cased and unaccented like the index; a document matches when its text contains the query, when the
 * full-text vector matches its words, or when its words are close (trigram word similarity, so a typo still finds
 * it). Best first: the trigram similarity, then the label. Removed records and clients the caller may not see never match.
 */
class JdbcSearchRepository(
    private val jdbc: JdbcClient,
) : SearchRepository {
    override fun search(query: SearchQuery): List<SearchResult> =
        jdbc
            .sql(
                """
                with q as (select lower(public.unaccent(cast(:text as text))) as t)
                select f.doc_type, f.doc_id, f.label, f.client_id, f.state,
                       greatest(public.similarity(f.search_text, q.t), public.word_similarity(q.t, f.search_text)) as rank
                from search_doc f, q
                where f.firm_id = :firm and not f.removed and f.doc_type in (:types) and ${Visibility.VISIBLE}
                    and (f.search_text like '%' || replace(replace(replace(q.t, '\', '\\'), '%', '\%'), '_', '\_') || '%' escape '\'
                         or f.search_vector @@ plainto_tsquery('simple', q.t)
                         or public.word_similarity(q.t, f.search_text) >= :close)
                order by rank desc, f.label, f.doc_id
                limit :limit
                """.trimIndent(),
            ).param("text", query.text)
            .param("firm", query.firmId)
            .param("viewer", query.viewer)
            .param("seeRestricted", query.seeRestricted)
            .param("types", query.types)
            .param("close", CLOSE)
            .param("limit", query.limit)
            .query { rs, _ ->
                SearchResult(
                    rs.getString("doc_type"),
                    rs.getObject("doc_id", UUID::class.java),
                    rs.getString("label"),
                    rs.getObject("client_id", UUID::class.java),
                    rs.getString("state"),
                    rs.getDouble("rank"),
                )
            }.list()

    private companion object {
        /** How close (trigram word similarity) a word must be to count as a match without containing the query. */
        const val CLOSE = 0.5
    }
}
