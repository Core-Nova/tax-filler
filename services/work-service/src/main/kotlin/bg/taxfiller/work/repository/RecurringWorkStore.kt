package bg.taxfiller.work.repository

import bg.taxfiller.work.entity.RecordRow
import bg.taxfiller.work.entity.RecurringJobRow
import bg.taxfiller.work.model.EngagementSubject
import bg.taxfiller.work.model.JobTemplateKind
import org.springframework.jdbc.core.simple.JdbcClient
import java.sql.Timestamp
import java.util.UUID

/**
 * Recurring work (AF08): the active job templates, the engagements of a service as the firm's jobs know them, the
 * period of an engagement that already has a job, and the ledger of what generation made. Callers bind the firm first.
 */
interface RecurringWorkStore {
    /** The firm's active job templates, oldest first. */
    fun activeTemplates(firmId: UUID): List<RecordRow>

    /** Every engagement of [serviceKey] that a job of the firm names (made from a signed proposal), in a stable order. */
    fun engagements(
        firmId: UUID,
        serviceKey: String,
    ): List<EngagementSubject>

    /** Whether a job of [engagementId] for [period] exists (one job per engagement and period). */
    fun jobExists(
        firmId: UUID,
        engagementId: UUID,
        period: String,
    ): Boolean

    /**
     * Claims the row's period of its engagement for its template with the job about to be made; false when generation has made
     * it before (also when that job was deleted since: a period is never made twice).
     */
    fun claim(row: RecurringJobRow): Boolean
}

class JdbcRecurringWorkStore(
    private val jdbc: JdbcClient,
) : RecurringWorkStore {
    override fun activeTemplates(firmId: UUID): List<RecordRow> =
        jdbc
            .sql(
                "select ${JdbcRecordRepository.COLUMNS} from job_template t where t.firm_id = ? and t.status = ? order by t.created_at, t.id",
            ).params(firmId, JobTemplateKind.ACTIVE)
            .query { rs, _ -> JdbcRecordRepository.readRow(rs) }
            .list()

    override fun engagements(
        firmId: UUID,
        serviceKey: String,
    ): List<EngagementSubject> =
        jdbc
            .sql(
                "select distinct t.client_id, t.data ->> 'entityId' as entity_id, t.data ->> 'engagementId' as engagement_id " +
                    "from job t where t.firm_id = ? and t.data ->> 'serviceKey' = ? and jsonb_exists(t.data, 'engagementId') " +
                    "and jsonb_exists(t.data, 'entityId') order by 3, 2, 1",
            ).params(firmId, serviceKey)
            .query { rs, _ ->
                EngagementSubject(
                    rs.getObject("client_id", UUID::class.java),
                    UUID.fromString(rs.getString("entity_id")),
                    UUID.fromString(rs.getString("engagement_id")),
                )
            }.list()

    override fun jobExists(
        firmId: UUID,
        engagementId: UUID,
        period: String,
    ): Boolean =
        jdbc
            .sql(
                "select count(*) from job t where t.firm_id = ? and t.data ->> 'engagementId' = ? " +
                    "and coalesce(t.data ->> 'period', '') = ?",
            ).params(firmId, engagementId.toString(), period)
            .query(Long::class.java)
            .single() > 0

    override fun claim(row: RecurringJobRow): Boolean =
        jdbc
            .sql(
                "insert into recurring_job (firm_id, template_id, engagement_id, period, job_id, created_at) " +
                    "values (?, ?, ?, ?, ?, ?) on conflict do nothing",
            ).params(row.firmId, row.templateId, row.engagementId, row.period, row.jobId, Timestamp.from(row.at))
            .update() == 1
}
