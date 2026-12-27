package bg.taxfiller.work.repository

import org.springframework.jdbc.core.simple.JdbcClient
import java.sql.ResultSet
import java.sql.Timestamp
import java.time.Instant
import java.util.UUID

/** A firm client's case (filing-service, AF57) as work-service knows it from `case.created`. */
data class ClientCase(
    val firmId: UUID,
    val caseId: UUID,
    val clientId: UUID,
    val taxYear: Int,
    val locked: Boolean,
)

/** The `client_case` projection (row-level security: the bound firm), plus the firm-less lookup of a case's firm. */
interface ClientCaseStore {
    /**
     * Until the transaction ends, no other one passes here for the same client group: the job of a signed proposal and
     * the case filing announces are made at the same moment, and the second must see the first to link the two.
     */
    fun lockClient(
        firmId: UUID,
        clientId: UUID,
    )

    /** Records the case once; a redelivery changes nothing. */
    fun link(
        case: ClientCase,
        taxpayerId: UUID?,
        at: Instant,
    )

    fun find(
        firmId: UUID,
        caseId: UUID,
    ): ClientCase?

    /** The client group's cases of [taxYear], oldest first. */
    fun ofClientYear(
        firmId: UUID,
        clientId: UUID,
        taxYear: Int,
    ): List<ClientCase>

    /** The client group's cases, newest year first. */
    fun ofClient(
        firmId: UUID,
        clientId: UUID,
    ): List<ClientCase>

    fun lock(
        firmId: UUID,
        caseId: UUID,
        locked: Boolean,
    )

    /** The firm of [caseId] (no firm bound: `case.answered` names the case only), or null when no firm knows it. */
    fun firmOf(caseId: UUID): UUID?
}

/** A return request waiting for its sync. */
data class DueSync(
    val firmId: UUID,
    val caseId: UUID,
    val attempts: Int,
    val dueAt: Instant,
)

/** The `return_sync` queue of the return's sync (AF58). */
interface ReturnSyncStore {
    /** Schedules [caseId] for [dueAt], or moves an existing row there (the debounce); attempts start over. */
    fun schedule(
        firmId: UUID,
        caseId: UUID,
        dueAt: Instant,
    )

    /** Syncs due at [now], oldest first, at most [limit] (no firm bound). */
    fun due(
        now: Instant,
        limit: Int,
    ): List<DueSync>

    /** Tries again at [dueAt] after a failed attempt. */
    fun retry(
        firmId: UUID,
        caseId: UUID,
        dueAt: Instant,
        attempts: Int,
    )

    /** The sync of [seen] is done; a row scheduled again meanwhile (a later `due_at`) stays. */
    fun done(seen: DueSync)
}

/** The `client_status` projection of practice's client group statuses (AF59). */
interface ClientStatusStore {
    fun set(
        firmId: UUID,
        clientId: UUID,
        status: String,
        at: Instant,
    )

    fun status(
        firmId: UUID,
        clientId: UUID,
    ): String?
}

class JdbcClientCaseStore(
    private val jdbc: JdbcClient,
) : ClientCaseStore {
    override fun lockClient(
        firmId: UUID,
        clientId: UUID,
    ) {
        jdbc
            .sql("select pg_advisory_xact_lock(hashtextextended(:key, 17))")
            .param("key", "return-case:$firmId:$clientId")
            .query { _, _ -> 1 }
            .list()
    }

    override fun link(
        case: ClientCase,
        taxpayerId: UUID?,
        at: Instant,
    ) {
        jdbc
            .sql(
                "insert into client_case (firm_id, case_id, client_id, tax_year, taxpayer_id, locked, created_at) " +
                    "values (?, ?, ?, ?, ?, false, ?) on conflict do nothing",
            ).params(case.firmId, case.caseId, case.clientId, case.taxYear, taxpayerId, Timestamp.from(at))
            .update()
    }

    override fun find(
        firmId: UUID,
        caseId: UUID,
    ): ClientCase? =
        jdbc
            .sql("select $COLUMNS from client_case where firm_id = ? and case_id = ?")
            .params(firmId, caseId)
            .query { rs, _ -> read(rs) }
            .optional()
            .orElse(null)

    override fun ofClientYear(
        firmId: UUID,
        clientId: UUID,
        taxYear: Int,
    ): List<ClientCase> =
        jdbc
            .sql("select $COLUMNS from client_case where firm_id = ? and client_id = ? and tax_year = ? order by created_at, case_id")
            .params(firmId, clientId, taxYear)
            .query { rs, _ -> read(rs) }
            .list()

    override fun ofClient(
        firmId: UUID,
        clientId: UUID,
    ): List<ClientCase> =
        jdbc
            .sql("select $COLUMNS from client_case where firm_id = ? and client_id = ? order by tax_year desc, created_at desc")
            .params(firmId, clientId)
            .query { rs, _ -> read(rs) }
            .list()

    override fun lock(
        firmId: UUID,
        caseId: UUID,
        locked: Boolean,
    ) {
        jdbc
            .sql("update client_case set locked = ? where firm_id = ? and case_id = ?")
            .params(locked, firmId, caseId)
            .update()
    }

    override fun firmOf(caseId: UUID): UUID? {
        jdbc
            .sql("select set_config('app.case_lookup', 'on', true)")
            .query(String::class.java)
            .single()
        return jdbc
            .sql("select firm_id from client_case where case_id = ? order by created_at limit 1")
            .param(caseId)
            .query(UUID::class.java)
            .optional()
            .orElse(null)
    }

    private fun read(rs: ResultSet) =
        ClientCase(
            rs.getObject("firm_id", UUID::class.java),
            rs.getObject("case_id", UUID::class.java),
            rs.getObject("client_id", UUID::class.java),
            rs.getInt("tax_year"),
            rs.getBoolean("locked"),
        )

    private companion object {
        const val COLUMNS = "firm_id, case_id, client_id, tax_year, locked"
    }
}

class JdbcReturnSyncStore(
    private val jdbc: JdbcClient,
) : ReturnSyncStore {
    override fun schedule(
        firmId: UUID,
        caseId: UUID,
        dueAt: Instant,
    ) {
        jdbc
            .sql(
                "insert into return_sync (firm_id, case_id, due_at, attempts) values (?, ?, ?, 0) " +
                    "on conflict (firm_id, case_id) do update set due_at = excluded.due_at, attempts = 0",
            ).params(firmId, caseId, Timestamp.from(dueAt))
            .update()
    }

    override fun due(
        now: Instant,
        limit: Int,
    ): List<DueSync> {
        jdbc
            .sql("select set_config('app.return_sync_sweep', 'on', true)")
            .query(String::class.java)
            .single()
        return jdbc
            .sql("select firm_id, case_id, attempts, due_at from return_sync where due_at <= ? order by due_at, case_id limit ?")
            .params(Timestamp.from(now), limit)
            .query { rs, _ ->
                DueSync(
                    rs.getObject("firm_id", UUID::class.java),
                    rs.getObject("case_id", UUID::class.java),
                    rs.getInt("attempts"),
                    rs.getTimestamp("due_at").toInstant(),
                )
            }.list()
    }

    override fun retry(
        firmId: UUID,
        caseId: UUID,
        dueAt: Instant,
        attempts: Int,
    ) {
        jdbc
            .sql("update return_sync set due_at = ?, attempts = ? where firm_id = ? and case_id = ?")
            .params(Timestamp.from(dueAt), attempts, firmId, caseId)
            .update()
    }

    override fun done(seen: DueSync) {
        jdbc
            .sql("delete from return_sync where firm_id = ? and case_id = ? and due_at <= ?")
            .params(seen.firmId, seen.caseId, Timestamp.from(seen.dueAt))
            .update()
    }
}

class JdbcClientStatusStore(
    private val jdbc: JdbcClient,
) : ClientStatusStore {
    override fun set(
        firmId: UUID,
        clientId: UUID,
        status: String,
        at: Instant,
    ) {
        jdbc
            .sql(
                "insert into client_status (firm_id, client_id, status, changed_at) values (?, ?, ?, ?) " +
                    "on conflict (firm_id, client_id) do update set status = excluded.status, changed_at = excluded.changed_at " +
                    "where client_status.changed_at <= excluded.changed_at",
            ).params(firmId, clientId, status, Timestamp.from(at))
            .update()
    }

    override fun status(
        firmId: UUID,
        clientId: UUID,
    ): String? =
        jdbc
            .sql("select status from client_status where firm_id = ? and client_id = ?")
            .params(firmId, clientId)
            .query(String::class.java)
            .optional()
            .orElse(null)
}
