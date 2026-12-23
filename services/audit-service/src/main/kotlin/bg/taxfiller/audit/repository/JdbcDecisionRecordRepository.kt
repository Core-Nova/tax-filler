package bg.taxfiller.audit.repository

import bg.taxfiller.audit.entity.ChainHeadEntity
import bg.taxfiller.audit.entity.DecisionRecordEntity
import org.springframework.jdbc.core.simple.JdbcClient
import java.sql.ResultSet
import java.sql.Timestamp
import java.time.Instant
import java.time.LocalDate
import java.util.UUID

/** PostgreSQL implementation of the trail's interfaces. Only INSERT and SELECT; deletion goes through the purge function. */
class JdbcDecisionRecordRepository(
    private val jdbc: JdbcClient,
) : DecisionAppender,
    DecisionChainReader,
    DecisionAccessReader,
    DecisionPurger,
    ErasedSubjectWriter {
    override fun lockDay(day: LocalDate) {
        jdbc
            .sql("select pg_advisory_xact_lock(?, ?)")
            .params(LOCK_CLASS, day.toEpochDay().toInt())
            .query { _, _ -> Unit }
            .list()
    }

    override fun exists(decisionId: UUID): Boolean =
        jdbc
            .sql("select count(*) from decision_record where decision_id = ?")
            .param(decisionId)
            .query(Long::class.java)
            .single() > 0

    override fun head(day: LocalDate): ChainHeadEntity? =
        jdbc
            .sql("select seq, hash from decision_record where day = ? order by seq desc limit 1")
            .param(day)
            .query { rs, _ -> ChainHeadEntity(rs.getLong("seq"), rs.getString("hash")) }
            .optional()
            .orElse(null)

    override fun insert(row: DecisionRecordEntity): Boolean =
        jdbc
            .sql(INSERT)
            .params(
                row.decisionId,
                row.schemaVersion,
                Timestamp.from(row.decidedAt),
                row.service,
                row.subject,
                row.actor,
                row.relationship,
                row.bundle,
                row.permission,
                row.resourceType,
                row.resourceId,
                row.owner,
                row.firmId,
                row.clientId,
                row.result,
                row.reason,
                row.needsSecondApprover,
                row.requestId,
                row.traceId,
                Timestamp.from(row.receivedAt),
                row.day,
                row.seq,
                row.prevHash,
                row.hash,
            ).update() == 1

    override fun page(
        day: LocalDate,
        afterSeq: Long,
        limit: Int,
    ): List<DecisionRecordEntity> =
        jdbc
            .sql("select * from decision_record where day = ? and seq > ? order by seq limit ?")
            .params(day, afterSeq, limit)
            .query { rs, _ -> entity(rs) }
            .list()

    override fun actedOnBySomeoneElse(query: AccessQuery): List<DecisionRecordEntity> =
        jdbc
            .sql(
                """
                select * from decision_record
                where (subject = ? or owner = ?) and coalesce(actor, subject) <> ?
                  and service <> all(string_to_array(?, ','))
                  and permission <> all(string_to_array(?, ','))
                  and resource_type <> all(string_to_array(?, ','))
                  and (?::timestamptz is null or (decided_at, decision_id) < (?::timestamptz, ?::uuid))
                order by decided_at desc, decision_id desc
                limit ?
                """.trimIndent(),
            ).params(
                query.subject,
                query.subject,
                query.subject,
                listParam(query.exclude.services),
                listParam(query.exclude.permissions),
                listParam(query.exclude.resourceTypes),
                query.beforeTime?.let(Timestamp::from),
                query.beforeTime?.let(Timestamp::from),
                query.beforeId,
                query.limit,
            ).query { rs, _ -> entity(rs) }
            .list()

    override fun inFirm(query: FirmAccessQuery): List<DecisionRecordEntity> =
        jdbc
            .sql(
                """
                select * from decision_record
                where firm_id = ?
                  and (?::text is null or client_id = ?)
                  and (?::text is null or coalesce(actor, subject) = ?)
                  and (?::text is null or permission = ?)
                  and (?::text is null or result = ?)
                  and (?::timestamptz is null or decided_at >= ?::timestamptz)
                  and (?::timestamptz is null or decided_at < ?::timestamptz)
                  and (?::timestamptz is null or (decided_at, decision_id) < (?::timestamptz, ?::uuid))
                order by decided_at desc, decision_id desc
                limit ?
                """.trimIndent(),
            ).params(
                query.firmId,
                query.clientId,
                query.clientId,
                query.filters.actorId,
                query.filters.actorId,
                query.filters.permission,
                query.filters.permission,
                query.filters.result,
                query.filters.result,
                query.filters.from?.let(Timestamp::from),
                query.filters.from?.let(Timestamp::from),
                query.filters.to?.let(Timestamp::from),
                query.filters.to?.let(Timestamp::from),
                query.beforeTime?.let(Timestamp::from),
                query.beforeTime?.let(Timestamp::from),
                query.beforeId,
                query.limit,
            ).query { rs, _ -> entity(rs) }
            .list()

    override fun staffActions(query: StaffActionQuery): List<DecisionRecordEntity> =
        jdbc
            .sql(
                """
                select * from decision_record
                where relationship = 'staff'
                  and (?::text is null or coalesce(actor, subject) = ?)
                  and (?::text is null or permission = ?)
                  and (?::timestamptz is null or (decided_at, decision_id) < (?::timestamptz, ?::uuid))
                order by decided_at desc, decision_id desc
                limit ?
                """.trimIndent(),
            ).params(
                query.staffId,
                query.staffId,
                query.permission,
                query.permission,
                query.beforeTime?.let(Timestamp::from),
                query.beforeTime?.let(Timestamp::from),
                query.beforeId,
                query.limit,
            ).query { rs, _ -> entity(rs) }
            .list()

    override fun purgeBefore(cutoff: LocalDate): Long =
        jdbc
            .sql("select purge_decision_records(?)")
            .param(cutoff)
            .query(Long::class.java)
            .single()

    override fun markErased(
        userId: String,
        erasedAt: Instant,
    ): Boolean =
        jdbc
            .sql("insert into erased_subject (user_id, erased_at) values (?, ?) on conflict (user_id) do nothing")
            .params(userId, Timestamp.from(erasedAt))
            .update() == 1

    override fun purgeErasedBefore(cutoff: Instant): Int =
        jdbc
            .sql("delete from erased_subject where erased_at < ?")
            .param(Timestamp.from(cutoff))
            .update()

    /** A set of codes as one comma-separated parameter for `string_to_array` (empty: an empty array, nothing left out). */
    private fun listParam(values: Set<String>): String {
        require(values.none { ',' in it }) { "a code to leave out holds a comma" }
        return values.sorted().joinToString(",")
    }

    private fun entity(rs: ResultSet): DecisionRecordEntity =
        DecisionRecordEntity(
            decisionId = rs.getObject("decision_id", UUID::class.java),
            schemaVersion = rs.getInt("schema_version"),
            decidedAt = rs.getTimestamp("decided_at").toInstant(),
            service = rs.getString("service"),
            subject = rs.getString("subject"),
            actor = rs.getString("actor"),
            relationship = rs.getString("relationship"),
            bundle = rs.getString("bundle"),
            permission = rs.getString("permission"),
            resourceType = rs.getString("resource_type"),
            resourceId = rs.getString("resource_id"),
            owner = rs.getString("owner"),
            firmId = rs.getString("firm_id"),
            clientId = rs.getString("client_id"),
            result = rs.getString("result"),
            reason = rs.getString("reason"),
            needsSecondApprover = rs.getBoolean("needs_second_approver"),
            requestId = rs.getString("request_id"),
            traceId = rs.getString("trace_id"),
            receivedAt = rs.getTimestamp("received_at").toInstant(),
            day = rs.getObject("day", LocalDate::class.java),
            seq = rs.getLong("seq"),
            prevHash = rs.getString("prev_hash"),
            hash = rs.getString("hash"),
        )

    private companion object {
        /** First key of the two-key advisory lock: "AUDI"; the second is the day. */
        const val LOCK_CLASS = 0x41554449

        val INSERT =
            """
            insert into decision_record (
                decision_id, schema_version, decided_at, service, subject, actor, relationship, bundle, permission,
                resource_type, resource_id, owner, firm_id, client_id, result, reason, needs_second_approver, request_id, trace_id,
                received_at, day, seq, prev_hash, hash
            ) values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            on conflict (decision_id) do nothing
            """.trimIndent()
    }
}
