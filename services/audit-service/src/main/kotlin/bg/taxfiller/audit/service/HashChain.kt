package bg.taxfiller.audit.service

import bg.taxfiller.security.authz.DecisionRecord
import bg.taxfiller.security.authz.DecisionRecords
import java.security.MessageDigest
import java.util.HexFormat

/**
 * The tamper evidence of the trail: each row's hash is sha256 over the previous row's hash followed by the record's
 * canonical JSON ([DecisionRecords.canonicalJson]: the published shape in its fixed key order, `owner` left out when
 * null so rows stored before that field existed still verify). Changing, removing or inserting a row breaks every hash
 * after it in that day's chain.
 */
object HashChain {
    /** `prev_hash` of the first row of a day. */
    val GENESIS: String = "0".repeat(64)

    fun hash(
        prevHash: String,
        record: DecisionRecord,
    ): String {
        val bytes = (prevHash + DecisionRecords.canonicalJson(record)).toByteArray(Charsets.UTF_8)
        return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(bytes))
    }
}
