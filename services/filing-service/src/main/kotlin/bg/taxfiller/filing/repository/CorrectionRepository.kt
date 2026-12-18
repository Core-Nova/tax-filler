package bg.taxfiller.filing.repository

import bg.taxfiller.filing.model.TaxCase
import org.springframework.dao.DuplicateKeyException
import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.stereotype.Repository
import java.util.UUID

/**
 * The corrective cases of `tax_case` (PV20): a correction is a case of the same taxpayer and year, kind `corrective`,
 * linked to the filed case it corrects at that case's frozen version. Reads and writes only `tax_case` rows.
 */
@Repository
class CorrectionRepository(
    private val jdbc: JdbcClient,
) {
    /**
     * Inserts an empty correction of [original] (status `in_progress`, version 0; the original's country, pinned and served
     * pack versions, currency and workspace, CY09) and returns
     * its id; null when a correction of it is already open (the partial unique index `tax_case_one_open_correction`).
     */
    fun insert(original: TaxCase): UUID? {
        val id = UUID.randomUUID()
        return try {
            jdbc
                .sql(
                    """
                    insert into tax_case (id, taxpayer_id, country, tax_year, currency, rule_pack_version, pack_version,
                                          workspace_id, kind, original_case_id, original_version)
                    values (?, ?, ?, ?, ?, ?, ?, ?, 'corrective', ?, ?)
                    """.trimIndent(),
                ).params(
                    id,
                    original.taxpayerId,
                    original.country,
                    original.taxYear,
                    original.currency,
                    original.rulePackVersion,
                    original.packVersion,
                    original.workspaceId,
                    original.id,
                    original.version,
                ).update()
            id
        } catch (_: DuplicateKeyException) {
            null
        }
    }

    /** The open correction (not filed, closed or abandoned) of [caseId], if there is one. */
    fun openCorrectionOf(caseId: UUID): UUID? =
        jdbc
            .sql(
                """
                select id from tax_case
                 where original_case_id = ? and kind = 'corrective' and status not in ('filed', 'closed', 'abandoned')
                """.trimIndent(),
            ).param(caseId)
            .query(UUID::class.java)
            .optional()
            .orElse(null)
}
