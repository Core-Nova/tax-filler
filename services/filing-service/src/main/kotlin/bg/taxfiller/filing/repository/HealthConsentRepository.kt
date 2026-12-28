package bg.taxfiller.filing.repository

import bg.taxfiller.filing.model.HealthConsent
import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.stereotype.Repository
import java.sql.ResultSet
import java.sql.Timestamp
import java.util.UUID

/** The `health_consent` table (V13): the newest `health_data` decision of each account, from identity's events. */
@Repository
class HealthConsentRepository(
    private val jdbc: JdbcClient,
) {
    fun find(taxpayerId: UUID): HealthConsent? =
        jdbc
            .sql("select taxpayer_id, decision, version, decided_at from health_consent where taxpayer_id = ?")
            .param(taxpayerId)
            .query { rs: ResultSet, _: Int -> map(rs) }
            .optional()
            .orElse(null)

    /**
     * Keeps [consent] unless a newer decision is already stored (events may arrive out of order); a redelivery of the
     * stored one writes it again; nothing is kept for an erased person. True when [consent] is now the stored decision.
     */
    fun record(consent: HealthConsent): Boolean =
        jdbc
            .sql(
                """
                insert into health_consent (taxpayer_id, decision, version, decided_at)
                select ?, ?, ?, ?::timestamptz where not exists (select 1 from erased_user where user_id = ?)
                on conflict (taxpayer_id) do update
                   set decision = excluded.decision, version = excluded.version, decided_at = excluded.decided_at,
                       recorded_at = now()
                 where health_consent.decided_at <= excluded.decided_at
                """.trimIndent(),
            ).params(consent.taxpayerId, consent.decision, consent.version, Timestamp.from(consent.decidedAt), consent.taxpayerId)
            .update() == 1

    private fun map(rs: ResultSet) =
        HealthConsent(
            taxpayerId = rs.getObject("taxpayer_id", UUID::class.java),
            decision = rs.getString("decision"),
            version = rs.getString("version"),
            decidedAt = rs.getTimestamp("decided_at").toInstant(),
        )
}
