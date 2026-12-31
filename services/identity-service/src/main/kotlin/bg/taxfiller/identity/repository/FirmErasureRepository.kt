package bg.taxfiller.identity.repository

import bg.taxfiller.identity.model.DataHandover
import bg.taxfiller.identity.model.FirmErasure
import bg.taxfiller.identity.model.FirmErasureState
import bg.taxfiller.identity.model.ServiceReply
import bg.taxfiller.messaging.KeptRecords
import com.fasterxml.jackson.databind.ObjectMapper
import com.fasterxml.jackson.module.kotlin.readValue
import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.stereotype.Repository
import java.sql.ResultSet
import java.time.Instant
import java.util.UUID

/** Rows of `firm_erasure_request` and `firm_erasure_service` (V48). Ids, codes, counts and times only. */
@Repository
class FirmErasureRepository(
    private val jdbc: JdbcClient,
    private val json: ObjectMapper,
) {
    fun insert(erasure: FirmErasure) {
        jdbc
            .sql(
                "insert into firm_erasure_request (id, firm_id, client_id, status, handover, requested_by, requested_at) " +
                    "values (?, ?, cast(? as uuid), ?, ?, ?, ?)",
            ).params(
                erasure.id,
                erasure.firmId,
                erasure.clientId,
                erasure.state.code,
                erasure.handover.code,
                erasure.requestedBy,
                pgTime(erasure.requestedAt),
            ).update()
    }

    fun find(id: UUID): FirmErasure? = list("select * from firm_erasure_request where id = ?", id).firstOrNull()

    /** The request locked until the transaction ends, so that a cancellation and the start cannot both win. */
    fun lock(id: UUID): FirmErasure? = list("select * from firm_erasure_request where id = ? for update", id).firstOrNull()

    fun ofFirm(firmId: UUID): List<FirmErasure> =
        list("select * from firm_erasure_request where firm_id = ? order by requested_at desc, id limit $PAGE", firmId)

    fun openOfFirm(firmId: UUID): List<FirmErasure> =
        list("select * from firm_erasure_request where firm_id = ? and status in ('requested', 'waiting', 'started')", firmId)

    fun inState(state: FirmErasureState): List<FirmErasure> =
        list("select * from firm_erasure_request where status = ? order by requested_at, id limit $PAGE", state.code)

    /** The second confirmation: the waiting time runs until [notBefore]. */
    fun confirmed(
        id: UUID,
        by: UUID,
        at: Instant,
        notBefore: Instant,
    ) {
        jdbc
            .sql("update firm_erasure_request set status = 'waiting', confirmed_by = ?, confirmed_at = ?, not_before = ? where id = ?")
            .params(by, pgTime(at), pgTime(notBefore), id)
            .update()
    }

    fun asked(
        id: UUID,
        round: Int,
        at: Instant,
    ) {
        jdbc.sql("update firm_erasure_request set round = ?, asked_at = ? where id = ?").params(round, pgTime(at), id).update()
    }

    /** [taxpayerIds]: whom the firm's workspace holds now; kept, as every later announcement names them again. */
    fun started(
        id: UUID,
        at: Instant,
        taxpayerIds: List<UUID>,
    ) {
        jdbc
            .sql(
                "update firm_erasure_request set status = 'started', started_at = ?, announced_at = ?, " +
                    "taxpayer_ids = cast(? as uuid[]) where id = ?",
            ).params(pgTime(at), pgTime(at), taxpayerIds.joinToString(",", "{", "}"), id)
            .update()
    }

    fun announced(
        id: UUID,
        at: Instant,
    ) {
        jdbc.sql("update firm_erasure_request set announced_at = ? where id = ?").params(pgTime(at), id).update()
    }

    fun completed(
        id: UUID,
        at: Instant,
    ) {
        jdbc
            .sql("update firm_erasure_request set status = 'completed', completed_at = ? where id = ?")
            .params(pgTime(at), id)
            .update()
    }

    /** Ends a request that never started: cancelled [by] a partner, or expired (null). */
    fun ended(
        id: UUID,
        state: FirmErasureState,
        by: UUID?,
        at: Instant,
    ) {
        jdbc
            .sql("update firm_erasure_request set status = ?, cancelled_by = cast(? as uuid), ended_at = ? where id = ?")
            .params(state.code, by, pgTime(at), id)
            .update()
    }

    /** Stores an answer; one about an earlier round than the stored one changes nothing. */
    fun answer(
        id: UUID,
        reply: ServiceReply,
        at: Instant,
    ) {
        jdbc
            .sql(
                """
                insert into firm_erasure_service (request_id, service, round, reasons, answered_at) values (?, ?, ?, cast(? as text[]), ?)
                on conflict (request_id, service) do update
                   set round = excluded.round, reasons = excluded.reasons, answered_at = excluded.answered_at
                 where coalesce(firm_erasure_service.round, 0) <= excluded.round
                """.trimIndent(),
            ).params(id, reply.service, reply.round, PgArrays.text(reply.reasons.toSet()), pgTime(at))
            .update()
    }

    /** Stores a confirmation. The first time stays; what is kept is the newest word, as it runs out over the years. */
    fun confirm(
        id: UUID,
        reply: ServiceReply,
    ) {
        jdbc
            .sql(
                """
                insert into firm_erasure_service (request_id, service, deleted, kept, confirmed_at)
                values (?, ?, cast(? as jsonb), cast(? as jsonb), ?)
                on conflict (request_id, service) do update
                   set deleted = excluded.deleted, kept = excluded.kept, reasons = '{}',
                       confirmed_at = coalesce(firm_erasure_service.confirmed_at, excluded.confirmed_at)
                """.trimIndent(),
            ).params(
                id,
                reply.service,
                json.writeValueAsString(reply.deleted),
                json.writeValueAsString(reply.kept),
                pgTime(checkNotNull(reply.confirmedAt)),
            ).update()
    }

    fun replies(id: UUID): List<ServiceReply> =
        jdbc
            .sql("select * from firm_erasure_service where request_id = ? order by service")
            .param(id)
            .query { rs: ResultSet, _: Int -> reply(rs) }
            .list()

    private fun list(
        sql: String,
        param: Any,
    ): List<FirmErasure> =
        jdbc
            .sql(sql)
            .param(param)
            .query { rs: ResultSet, _: Int -> map(rs) }
            .list()

    private fun reply(rs: ResultSet) =
        ServiceReply(
            service = rs.getString("service"),
            round = rs.getObject("round", Int::class.javaObjectType),
            reasons = PgArrays.readText(rs, "reasons").sorted(),
            confirmedAt = rs.pgInstant("confirmed_at"),
            deleted = rs.getString("deleted")?.let { json.readValue<Map<String, Long>>(it) }.orEmpty(),
            kept = rs.getString("kept")?.let { json.readValue<List<KeptRecords>>(it) }.orEmpty(),
        )

    private fun map(rs: ResultSet) =
        FirmErasure(
            id = rs.getObject("id", UUID::class.java),
            firmId = rs.getObject("firm_id", UUID::class.java),
            clientId = rs.getObject("client_id", UUID::class.java),
            state = FirmErasureState.of(rs.getString("status")),
            handover = checkNotNull(DataHandover.of(rs.getString("handover"))),
            requestedBy = rs.getObject("requested_by", UUID::class.java),
            requestedAt = rs.pgInstant("requested_at")!!,
            confirmedAt = rs.pgInstant("confirmed_at"),
            notBefore = rs.pgInstant("not_before"),
            round = rs.getInt("round"),
            askedAt = rs.pgInstant("asked_at"),
            startedAt = rs.pgInstant("started_at"),
            announcedAt = rs.pgInstant("announced_at"),
            completedAt = rs.pgInstant("completed_at"),
            taxpayerIds = (rs.getArray("taxpayer_ids").array as Array<*>).filterIsInstance<UUID>(),
        )

    private companion object {
        const val PAGE = 200
    }
}
