package bg.taxfiller.work.repository

import bg.taxfiller.work.entity.RecordRow
import org.springframework.jdbc.core.simple.JdbcClient
import java.util.UUID

/** What the scheduled reminders (AF09) read beyond the record tables. */
interface RequestReminderStore {
    /** The firms with a document request still open (the sweep: no firm bound). */
    fun firmsWithOpenRequests(): List<UUID>

    /** The firm's open requests, oldest first (the firm bound). */
    fun openRequests(firmId: UUID): List<RecordRow>
}

class JdbcRequestReminderStore(
    private val jdbc: JdbcClient,
) : RequestReminderStore {
    override fun firmsWithOpenRequests(): List<UUID> {
        jdbc
            .sql("select set_config('app.request_sweep', 'on', true)")
            .query(String::class.java)
            .single()
        return jdbc
            .sql("select distinct firm_id from doc_request where status in ('sent', 'viewed', 'partial') order by 1")
            .query(UUID::class.java)
            .list()
    }

    override fun openRequests(firmId: UUID): List<RecordRow> =
        jdbc
            .sql(
                "select ${JdbcRecordRepository.COLUMNS} from doc_request t where t.firm_id = ? " +
                    "and t.status in ('sent', 'viewed', 'partial') order by t.created_at, t.id",
            ).params(firmId)
            .query { rs, _ -> JdbcRecordRepository.readRow(rs) }
            .list()
}

/** What the portal's request list reads: the requests of the client groups a contact may upload for. */
interface PortalRequestStore {
    /** Requests of [clientIds] that went out and are not cancelled, newest first, at most [limit]. */
    fun forClients(
        firmId: UUID,
        clientIds: List<UUID>,
        limit: Int,
    ): List<RecordRow>
}

class JdbcPortalRequestStore(
    private val jdbc: JdbcClient,
) : PortalRequestStore {
    override fun forClients(
        firmId: UUID,
        clientIds: List<UUID>,
        limit: Int,
    ): List<RecordRow> =
        if (clientIds.isEmpty()) {
            emptyList()
        } else {
            jdbc
                .sql(
                    "select ${JdbcRecordRepository.COLUMNS} from doc_request t where t.firm_id = ? and t.client_id = any(?) " +
                        "and t.status <> 'cancelled' order by t.created_at desc, t.id limit ?",
                ).params(firmId, clientIds.toTypedArray(), limit)
                .query { rs, _ -> JdbcRecordRepository.readRow(rs) }
                .list()
        }
}
