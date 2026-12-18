package bg.taxfiller.practice.repository

import bg.taxfiller.practice.dto.ContactMatchItem
import com.fasterxml.jackson.databind.ObjectMapper
import org.springframework.jdbc.core.simple.JdbcClient
import java.util.UUID

/** Active contacts of a firm by e-mail address (case ignored), for conversation-service's sender matching (AF14). */
fun interface ContactMatches {
    fun byEmail(
        firmId: UUID,
        email: String,
        limit: Int,
    ): List<ContactMatchItem>
}

/** [ContactMatches] over the `contact` table, in the caller's firm transaction (row-level security bound). */
class JdbcContactMatches(
    private val jdbc: JdbcClient,
    private val json: ObjectMapper,
) : ContactMatches {
    override fun byEmail(
        firmId: UUID,
        email: String,
        limit: Int,
    ): List<ContactMatchItem> =
        jdbc
            .sql(
                "select id, client_id, data::text as data from contact where firm_id = ? and status = 'active' " +
                    "and lower(data ->> 'email') = lower(?) order by client_id, id limit ?",
            ).params(firmId, email.trim(), limit)
            .query { rs, _ ->
                val entities =
                    json
                        .readTree(rs.getString("data"))
                        .path("roles")
                        .map { it.path("entityId") }
                        .map { if (it.isTextual) it.asText() else null }
                        .distinct()
                ContactMatchItem(
                    rs.getObject("client_id", UUID::class.java),
                    rs.getObject("id", UUID::class.java),
                    entities.singleOrNull()?.let(UUID::fromString),
                )
            }.list()
}
