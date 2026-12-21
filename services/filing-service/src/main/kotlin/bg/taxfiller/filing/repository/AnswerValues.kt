package bg.taxfiller.filing.repository

import bg.taxfiller.filing.crypto.EncryptedValue
import bg.taxfiller.filing.crypto.FieldCipher
import com.fasterxml.jackson.databind.ObjectMapper
import java.sql.ResultSet
import java.util.UUID

/** The stored form of one answer: plain JSON in `value`, or sealed in `value_enc` / `value_kid` (AF57). */
internal data class StoredAnswerValue(
    val plain: String?,
    val sealed: EncryptedValue?,
)

/**
 * Seals and opens answer values (AF57). An answer of a firm's client's case is sealed with [FieldCipher] (the taxpayer's
 * data key while flag `privacy.taxpayer_keys` is on for her, AC09) and `value` stays null; every other answer stays
 * plain JSON, as before. Reading opens either kind, so the interview, checks, computation and a delegate's read see the
 * same values. Never logs a value.
 */
internal class AnswerValues(
    private val cipher: FieldCipher,
    private val json: ObjectMapper,
) {
    /** The stored form of [value] for [caseId]: sealed when [sealed] (a firm's client's case), else plain JSON. */
    fun store(
        caseId: UUID,
        value: Any,
        sealed: Boolean,
    ): StoredAnswerValue {
        val text = json.writeValueAsString(value)
        return if (sealed) StoredAnswerValue(null, cipher.encrypt(text, caseId, COLUMN)) else StoredAnswerValue(text, null)
    }

    /** The value of the row at [rs] (columns `value`, `value_enc`, `value_kid`), opened when sealed. */
    fun read(
        rs: ResultSet,
        caseId: UUID,
    ): Any? {
        val payload = rs.getString("value_enc")
        val sealed = payload?.let { EncryptedValue(rs.getString("value_kid"), it) }
        val text = sealed?.let { cipher.decrypt(it, caseId, COLUMN) } ?: rs.getString("value")
        return text?.let { json.readValue(it, Any::class.java) }
    }

    companion object {
        /** Part of the associated data of a sealed answer: renaming it makes stored answers unreadable. */
        const val COLUMN = "value_enc"

        /** The columns [read] needs. */
        const val SELECTED = "value::text as value, value_enc, value_kid"
    }
}
