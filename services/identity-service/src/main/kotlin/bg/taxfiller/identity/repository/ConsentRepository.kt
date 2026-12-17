package bg.taxfiller.identity.repository

import bg.taxfiller.identity.entity.ConsentEntity
import bg.taxfiller.identity.entity.ConsentRecordEntity
import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.stereotype.Repository
import java.sql.ResultSet
import java.sql.Timestamp
import java.time.Instant
import java.util.UUID

/** Reads and records the consents of an account: the append-only `consent_record` history (D15) and the legacy `consent` table. */
@Repository
class ConsentRepository(
    private val jdbc: JdbcClient,
) {
    /** The legacy rows; kept while the previous release still reads them. */
    fun consentsOf(userId: UUID): List<ConsentEntity> =
        jdbc
            .sql("select kind, version, given_at from consent where user_id = ? order by given_at, kind")
            .param(userId)
            .query { rs, _ -> ConsentEntity(rs.getString("kind"), rs.getString("version"), rs.getTimestamp("given_at").toInstant()) }
            .list()

    /** Every decision of the account, newest first (the order rows were written in). */
    fun history(userId: UUID): List<ConsentRecordEntity> =
        jdbc
            .sql(
                "select purpose, version, decision, channel, decided_at from consent_record where user_id = ? order by id desc",
            ).param(userId)
            .query { rs: ResultSet, _: Int -> map(rs) }
            .list()

    /** Appends one decision; a given consent is also written to the legacy table (expand then contract). */
    fun append(
        userId: UUID,
        record: ConsentRecordEntity,
    ) {
        jdbc
            .sql(
                "insert into consent_record (user_id, purpose, version, decision, channel, decided_at) values (?, ?, ?, ?, ?, ?)",
            ).params(userId, record.purpose, record.version, record.decision, record.channel, Timestamp.from(record.decidedAt))
            .update()
        if (record.decision == GIVEN) record(userId, record.purpose, record.version, record.decidedAt)
    }

    /** Records one consent in the legacy table; giving the same kind and version again keeps the first time. */
    private fun record(
        userId: UUID,
        kind: String,
        version: String,
        at: Instant,
    ) {
        jdbc
            .sql("insert into consent (user_id, kind, version, given_at) values (?, ?, ?, ?) on conflict do nothing")
            .params(userId, kind, version, Timestamp.from(at))
            .update()
    }

    private fun map(rs: ResultSet) =
        ConsentRecordEntity(
            purpose = rs.getString("purpose"),
            version = rs.getString("version"),
            decision = rs.getString("decision"),
            channel = rs.getString("channel"),
            decidedAt = rs.getTimestamp("decided_at").toInstant(),
        )

    private companion object {
        const val GIVEN = "given"
    }
}
