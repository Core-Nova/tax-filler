package bg.taxfiller.filing.repository

import bg.taxfiller.filing.event.CaseEventRecorder
import bg.taxfiller.filing.model.FirmClientCase
import bg.taxfiller.filing.model.NewCase
import bg.taxfiller.filing.model.TaxCase
import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.stereotype.Repository
import org.springframework.transaction.annotation.Transactional
import java.sql.Timestamp
import java.time.Instant
import java.time.LocalDate
import java.util.UUID

/** The firm-client columns of `tax_case` (AF57, AF60): opening her case for a firm, the submit mark and her paid note. */
@Repository
class FirmCaseRepository(
    private val jdbc: JdbcClient,
    private val cases: CaseRepository,
    private val events: CaseEventRecorder,
) {
    /**
     * Opens the original case of [taxpayerId] in [new]'s country and year for the firm in [request], recording
     * `case.created` (with the firm ids) once. Null when the taxpayer already has a case there (nothing is changed).
     */
    @Transactional
    fun create(
        taxpayerId: UUID,
        new: NewCase,
        request: FirmClientCase,
    ): TaxCase? {
        val inserted =
            jdbc
                .sql(
                    """
                    insert into tax_case (id, taxpayer_id, country, tax_year, currency, pack_version, firm_id, firm_client_id)
                    values (?, ?, ?, ?, ?, ?, ?, ?)
                    on conflict (taxpayer_id, country, tax_year) where kind = 'original' do nothing
                    """.trimIndent(),
                ).params(
                    UUID.randomUUID(),
                    taxpayerId,
                    new.country,
                    new.taxYear,
                    new.currency,
                    new.packVersion,
                    request.firmId,
                    request.clientId,
                ).update() == 1
        if (!inserted) return null
        val case = cases.currentOf(taxpayerId, new.country, new.taxYear)!!
        events.created(case)
        return case
    }

    /** Marks the questionnaire sent to the firm; a second submit keeps the first time. */
    fun markSubmitted(
        caseId: UUID,
        at: Instant,
    ) {
        jdbc
            .sql("update tax_case set submitted_at = coalesce(submitted_at, ?) where id = ?")
            .params(Timestamp.from(at), caseId)
            .update()
    }

    /** Stores her own note of the day she paid (replacing an earlier one); the case version is not bumped. */
    fun setPaidOn(
        caseId: UUID,
        paidOn: LocalDate,
    ) {
        jdbc
            .sql("update tax_case set paid_on = ? where id = ?")
            .params(java.sql.Date.valueOf(paidOn), caseId)
            .update()
    }
}
