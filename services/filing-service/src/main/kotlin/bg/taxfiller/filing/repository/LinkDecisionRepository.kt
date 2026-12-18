package bg.taxfiller.filing.repository

import bg.taxfiller.filing.model.LinkClaims
import bg.taxfiller.filing.model.LinkDecisionKind
import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.stereotype.Repository
import java.time.Instant
import java.time.OffsetDateTime
import java.time.ZoneOffset
import java.util.UUID

/** The decisions made through approval links (AC07, table `link_decision`, V27): one per link. */
@Repository
class LinkDecisionRepository(
    private val jdbc: JdbcClient,
) {
    fun exists(linkId: UUID): Boolean =
        jdbc
            .sql("select count(*) from link_decision where link_id = ?")
            .param(linkId)
            .query(Long::class.java)
            .single() > 0

    /** Records the decision of [claims]'s link; false when the link already decided (the primary key holds, whatever races). */
    fun insert(
        claims: LinkClaims,
        kind: LinkDecisionKind,
        at: Instant,
    ): Boolean =
        jdbc
            .sql(
                """
                insert into link_decision (link_id, case_id, taxpayer_id, case_version, decision, amr, decided_at)
                values (?, ?, ?, ?, ?, ?, ?)
                on conflict (link_id) do nothing
                """.trimIndent(),
            ).params(
                claims.linkId,
                claims.caseId,
                claims.taxpayerId,
                claims.caseVersion,
                kind.wire,
                claims.amr.sorted().joinToString(" "),
                OffsetDateTime.ofInstant(at, ZoneOffset.UTC),
            ).update() == 1
}
