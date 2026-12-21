package bg.taxfiller.filing.repository

import bg.taxfiller.filing.crypto.EncryptedValue
import bg.taxfiller.filing.crypto.FieldCipher
import bg.taxfiller.filing.model.ApprovalMark
import bg.taxfiller.filing.model.SavedOutcome
import bg.taxfiller.filing.model.TaxCase
import java.sql.ResultSet
import java.util.UUID

/** Reads a `tax_case` row into a [TaxCase], opening the sealed status note with [cipher]. */
internal class TaxCaseRows(
    private val cipher: FieldCipher,
) {
    fun map(
        rs: ResultSet,
        @Suppress("UNUSED_PARAMETER") row: Int,
    ) = TaxCase(
        id = rs.getObject("id", UUID::class.java),
        taxpayerId = rs.getObject("taxpayer_id", UUID::class.java),
        taxYear = rs.getInt("tax_year"),
        country = rs.getString("country"),
        currency = rs.getString("currency"),
        status = rs.getString("status"),
        rulePackVersion = rs.getString("rule_pack_version"),
        version = rs.getInt("version"),
        createdAt = rs.getTimestamp("created_at").toInstant(),
        updatedAt = rs.getTimestamp("updated_at").toInstant(),
        outcome =
            rs.getString("outcome_key")?.let {
                SavedOutcome(it, rs.getString("outcome_reason"), rs.getString("outcome_question"), rs.getString("outcome_pack_version"))
            },
        statusNote = openNote(rs),
        prepared = markOf(rs, "prepared"),
        approval = markOf(rs, "approved"),
        kind = rs.getString("kind"),
        originalCaseId = rs.getObject("original_case_id", UUID::class.java),
        originalVersion = rs.getObject("original_version") as Int?,
        filed = markOf(rs, "filed"),
        packVersion = rs.getString("pack_version"),
        workspaceId = rs.getObject("workspace_id", UUID::class.java),
        firmId = rs.getObject("firm_id", UUID::class.java),
        firmClientId = rs.getObject("firm_client_id", UUID::class.java),
        submittedAt = rs.getTimestamp("submitted_at")?.toInstant(),
        paidOn = rs.getDate("paid_on")?.toLocalDate(),
    )

    private fun markOf(
        rs: ResultSet,
        prefix: String,
    ): ApprovalMark? {
        val by = rs.getObject("${prefix}_by", UUID::class.java) ?: return null
        val at = rs.getTimestamp("${prefix}_at") ?: return null
        return ApprovalMark(by, at.toInstant())
    }

    private fun openNote(rs: ResultSet): String? {
        val payload = rs.getString("status_note_enc") ?: return null
        val value = EncryptedValue(rs.getString("status_note_kid"), payload)
        return cipher.decrypt(value, rs.getObject("id", UUID::class.java), STATUS_NOTE)
    }

    companion object {
        /** Part of the associated data of the sealed note: renaming it makes stored notes unreadable. */
        const val STATUS_NOTE = "status_note_enc"
    }
}
