package bg.taxfiller.compliance.repository

import bg.taxfiller.compliance.entity.SweptFile
import org.springframework.jdbc.core.simple.JdbcClient
import java.sql.Timestamp
import java.time.Instant
import java.time.LocalDate
import java.util.UUID

/**
 * The identity documents near expiry (AF33): which files hold one whose current threshold has not been announced
 * (across firms, read-only, `app.id_expiry_sweep`), and the alerts sent, one per file, document and threshold
 * (`aml_id_alert`, bound to the firm).
 */
interface IdExpiryStore {
    /**
     * Files under review or approved with an `id_card` reference whose `expiresOn` is on or before [until] and whose
     * threshold as of [today] (`expired` on or before [today], `7` within [week], else `30`) has no alert yet; at most
     * [limit], earliest expiry first.
     */
    fun filesDue(
        today: LocalDate,
        week: LocalDate,
        until: LocalDate,
        limit: Int,
    ): List<SweptFile>

    /** Records the alert of [threshold] for one document; false when it was already recorded (nothing to send). */
    fun markSent(
        firmId: UUID,
        fileId: UUID,
        documentId: UUID,
        threshold: String,
        at: Instant,
    ): Boolean
}

class JdbcIdExpiryStore(
    private val jdbc: JdbcClient,
) : IdExpiryStore {
    override fun filesDue(
        today: LocalDate,
        week: LocalDate,
        until: LocalDate,
        limit: Int,
    ): List<SweptFile> {
        jdbc
            .sql("select set_config('app.id_expiry_sweep', 'on', true)")
            .query(String::class.java)
            .single()
        return jdbc
            .sql(DUE)
            .param("today", today.toString())
            .param("week", week.toString())
            .param("until", until.toString())
            .param("limit", limit)
            .query { rs, _ -> SweptFile(rs.getObject("firm_id", UUID::class.java), rs.getObject("id", UUID::class.java)) }
            .list()
    }

    override fun markSent(
        firmId: UUID,
        fileId: UUID,
        documentId: UUID,
        threshold: String,
        at: Instant,
    ): Boolean =
        jdbc
            .sql(
                "insert into aml_id_alert (firm_id, aml_file_id, document_id, threshold, sent_at) values (?, ?, ?, ?, ?) " +
                    "on conflict do nothing",
            ).params(firmId, fileId, documentId, threshold, Timestamp.from(at))
            .update() == 1

    private companion object {
        val DUE =
            """
            select f.firm_id, f.id, min(d.value ->> 'expiresOn') as first_expiry
            from aml_file f cross join lateral jsonb_array_elements(f.data -> 'documents') d
            where $FIRM_IS_THERE and d.value ->> 'kind' = 'id_card' and d.value ->> 'expiresOn' is not null
              and d.value ->> 'expiresOn' <= :until and d.value ->> 'supersededAt' is null
              and not exists (
                select 1 from aml_id_alert a
                where a.firm_id = f.firm_id and a.aml_file_id = f.id and a.document_id::text = d.value ->> 'documentId'
                  and a.threshold = case when d.value ->> 'expiresOn' <= :today then 'expired'
                                         when d.value ->> 'expiresOn' <= :week then '7' else '30' end)
            group by f.firm_id, f.id
            order by first_expiry, f.id
            limit :limit
            """.trimIndent()
    }
}
