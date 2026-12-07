package bg.taxfiller.records

import org.springframework.jdbc.core.simple.JdbcClient
import java.security.MessageDigest
import java.sql.Timestamp
import java.time.Clock
import java.util.HexFormat
import java.util.UUID

/** A stored answer to a create, returned again for a retry with the same `Idempotency-Key`. */
data class StoredAnswer(
    val status: Int,
    val body: String,
)

/**
 * `Idempotency-Key` for creates (`idempotency_key`, [RecordsSchema]): the first request with a key runs and its answer
 * is stored in the same transaction; a retry with the same key and body gets that answer and creates nothing; the same
 * key with another body is 422 `idempotency_key_reused`. Keys are per firm. Only the hash of the body is kept.
 */
class IdempotencyStore(
    private val jdbc: JdbcClient,
    private val clock: Clock = Clock.systemUTC(),
) {
    /** The stored answer for [key], or null when this is the first time; locks the key until the transaction ends. */
    fun previous(
        firmId: UUID,
        key: UUID,
        requestBody: String,
    ): StoredAnswer? {
        val hash = hash(requestBody)
        val row =
            jdbc
                .sql("select request_hash, status, body from idempotency_key where firm_id = ? and key = ? for update")
                .params(firmId, key)
                .query { rs, _ -> Triple(rs.getString(1), rs.getInt(2), rs.getString(3)) }
                .optional()
                .orElse(null) ?: return null
        if (row.first != hash) throw IdempotencyKeyReusedException()
        return StoredAnswer(row.second, row.third)
    }

    /** Stores the answer of the first request with [key]. A concurrent first request with the same key fails here. */
    fun remember(
        firmId: UUID,
        key: UUID,
        requestBody: String,
        answer: StoredAnswer,
    ) {
        jdbc
            .sql("insert into idempotency_key (firm_id, key, request_hash, status, body, created_at) values (?, ?, ?, ?, ?, ?)")
            .params(firmId, key, hash(requestBody), answer.status, answer.body, Timestamp.from(clock.instant()))
            .update()
    }

    private fun hash(body: String): String = HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(body.toByteArray()))
}
