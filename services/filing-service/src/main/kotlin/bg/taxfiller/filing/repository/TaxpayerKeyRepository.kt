package bg.taxfiller.filing.repository

import bg.taxfiller.security.envelope.WrappedKey
import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.stereotype.Repository
import java.sql.Timestamp
import java.time.Instant
import java.util.UUID

/** One row of `taxpayer_data_key` (V26): the wrapped DEK, or a tombstone ([key] null) once it was shredded. */
data class StoredTaxpayerKey(
    val taxpayerId: UUID,
    val key: WrappedKey?,
    val shreddedAt: Instant?,
)

/** The wrapped data keys of the taxpayers filing-service holds data for (AC09), and the case-to-taxpayer lookup. */
@Repository
class TaxpayerKeyRepository(
    private val jdbc: JdbcClient,
) {
    /** The taxpayer of [caseId] (`tax_case.taxpayer_id`), or null for an unknown case. */
    fun taxpayerOfCase(caseId: UUID): UUID? =
        jdbc
            .sql("select taxpayer_id from tax_case where id = ?")
            .param(caseId)
            .query(UUID::class.java)
            .optional()
            .orElse(null)

    fun find(taxpayerId: UUID): StoredTaxpayerKey? =
        jdbc
            .sql("select taxpayer_id, kek_id, wrapped_key, shredded_at from taxpayer_data_key where taxpayer_id = ?")
            .param(taxpayerId)
            .query { rs, _ ->
                StoredTaxpayerKey(
                    rs.getObject("taxpayer_id", UUID::class.java),
                    rs.getString("kek_id")?.let { WrappedKey(it, rs.getString("wrapped_key")) },
                    rs.getTimestamp("shredded_at")?.toInstant(),
                )
            }.optional()
            .orElse(null)

    /** Stores the first key of [taxpayerId]; false when one (or a tombstone) is already there (another instance won). */
    fun insertIfAbsent(
        taxpayerId: UUID,
        key: WrappedKey,
        at: Instant,
    ): Boolean =
        jdbc
            .sql(
                """insert into taxpayer_data_key (taxpayer_id, kek_id, wrapped_key, created_at) values (?, ?, ?, ?)
                   on conflict (taxpayer_id) do nothing""",
            ).params(taxpayerId, key.kekId, key.wrapped, Timestamp.from(at))
            .update() == 1

    /**
     * Destroys the wrapped key of [taxpayerId] and leaves a tombstone (also for a taxpayer that never had a key, so none
     * is created later). True when a key was destroyed now.
     */
    fun shred(
        taxpayerId: UUID,
        at: Instant,
    ): Boolean {
        val destroyed =
            jdbc
                .sql(
                    """update taxpayer_data_key set kek_id = null, wrapped_key = null, shredded_at = ?
                       where taxpayer_id = ? and wrapped_key is not null""",
                ).params(Timestamp.from(at), taxpayerId)
                .update() == 1
        jdbc
            .sql(
                """insert into taxpayer_data_key (taxpayer_id, created_at, shredded_at) values (?, ?, ?)
                   on conflict (taxpayer_id) do nothing""",
            ).params(taxpayerId, Timestamp.from(at), Timestamp.from(at))
            .update()
        return destroyed
    }

    /** Up to [limit] keys wrapped with another KEK than [activeKekId] (rotation). */
    fun wrappedWithOtherKek(
        activeKekId: String,
        limit: Int,
    ): List<StoredTaxpayerKey> =
        jdbc
            .sql(
                """select taxpayer_id, kek_id, wrapped_key from taxpayer_data_key
                   where kek_id is not null and kek_id <> ? order by taxpayer_id limit ?""",
            ).params(activeKekId, limit)
            .query { rs, _ ->
                StoredTaxpayerKey(
                    rs.getObject("taxpayer_id", UUID::class.java),
                    WrappedKey(rs.getString("kek_id"), rs.getString("wrapped_key")),
                    null,
                )
            }.list()

    /** Replaces the wrap of [taxpayerId] when it is still [old]; false when it changed meanwhile (or was shredded). */
    fun rewrap(
        taxpayerId: UUID,
        old: WrappedKey,
        new: WrappedKey,
        at: Instant,
    ): Boolean =
        jdbc
            .sql(
                """update taxpayer_data_key set kek_id = ?, wrapped_key = ?, rewrapped_at = ?
                   where taxpayer_id = ? and kek_id = ? and wrapped_key = ?""",
            ).params(new.kekId, new.wrapped, Timestamp.from(at), taxpayerId, old.kekId, old.wrapped)
            .update() == 1

    /** How many keys each KEK id wraps (the runbook's check before a KEK is retired). */
    fun countByKek(): Map<String, Long> =
        jdbc
            .sql("select kek_id, count(*) as n from taxpayer_data_key where kek_id is not null group by kek_id")
            .query { rs, _ -> rs.getString("kek_id") to rs.getLong("n") }
            .list()
            .toMap()
}
