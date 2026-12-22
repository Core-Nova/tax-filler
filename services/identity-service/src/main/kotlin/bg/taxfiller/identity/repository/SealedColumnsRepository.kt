package bg.taxfiller.identity.repository

import org.springframework.jdbc.core.simple.JdbcClient

/**
 * A table whose [columns] hold values that name their key (`kid:base64`, or none for the legacy key), keyed by [id]
 * ([idType] is its SQL type). Only the specs in [SealedColumns] exist, so no name here ever comes from a request.
 */
data class SealedColumns(
    val table: String,
    val id: String,
    val idType: String,
    val columns: List<String>,
)

/** The tables the key rotation (P07) walks. */
object SealedColumnSpecs {
    /** TOTP secrets, under the MFA keys. */
    val TOTP = SealedColumns("user_totp", "user_id", "uuid", listOf("secret_cipher"))

    /** Managed clients' label and contact address (AC06), under the MFA keys. */
    val MANAGED_CLIENT = SealedColumns("managed_client", "taxpayer_id", "uuid", listOf("display_name_cipher", "email_cipher"))

    /** Accounts' phone numbers (AF21), under the MFA keys. */
    val ACCOUNT_PHONE = SealedColumns("account_phone", "user_id", "uuid", listOf("phone_cipher"))

    /** The name typed on a firm's public page (AF56), under the MFA keys. */
    val SIGNUP_ORIGIN = SealedColumns("signup_origin", "id", "uuid", listOf("display_name_cipher"))

    /** The private halves of the signing keys, under the signing KEKs (a retired key has none). */
    val SIGNING_KEY = SealedColumns("signing_key", "kid", "text", listOf("private_key_enc"))

    val ALL = listOf(TOTP, MANAGED_CLIENT, ACCOUNT_PHONE, SIGNUP_ORIGIN, SIGNING_KEY)
}

/** One row of a [SealedColumns] table: its id as text and the stored values by column (null where empty). */
data class SealedColumnsRow(
    val id: String,
    val values: Map<String, String?>,
)

/** What the re-seal job reads and writes; values stay sealed here. */
interface SealedColumnsRepository {
    /** Up to [limit] rows after [after] (null: from the start) with a value not sealed with [activeKeyId], by id. */
    fun due(
        spec: SealedColumns,
        activeKeyId: String,
        after: SealedColumnsRow?,
        limit: Int,
    ): List<SealedColumnsRow>

    /** Values per key id (`legacy` for values without a key id). */
    fun usage(spec: SealedColumns): Map<String, Long>

    /** Writes [values] to [row] only if every column still holds what was read (compare-and-set); false otherwise. */
    fun replace(
        spec: SealedColumns,
        row: SealedColumnsRow,
        values: Map<String, String?>,
    ): Boolean
}

class JdbcSealedColumnsRepository(
    private val jdbc: JdbcClient,
) : SealedColumnsRepository {
    override fun due(
        spec: SealedColumns,
        activeKeyId: String,
        after: SealedColumnsRow?,
        limit: Int,
    ): List<SealedColumnsRow> {
        val s = checked(spec)
        val stale = s.columns.joinToString(" or ") { "($it is not null and not starts_with($it, :prefix))" }
        return jdbc
            .sql(
                "select cast(${s.id} as text) as row_id, ${s.columns.joinToString()} from ${s.table} " +
                    "where cast(${s.id} as text) > :after and ($stale) order by cast(${s.id} as text) limit :limit",
            ).param("prefix", "$activeKeyId:")
            .param("after", after?.id.orEmpty())
            .param("limit", limit)
            .query { rs, _ -> SealedColumnsRow(rs.getString("row_id"), s.columns.associateWith { rs.getString(it) }) }
            .list()
    }

    override fun usage(spec: SealedColumns): Map<String, Long> {
        val s = checked(spec)
        val values = s.columns.joinToString(", ") { "($it)" }
        return jdbc
            .sql(
                "select case when position(':' in v) > 0 then split_part(v, ':', 1) else 'legacy' end as key_id, count(*) as n " +
                    "from ${s.table} cross join lateral (values $values) as c(v) where v is not null group by 1",
            ).query { rs, _ -> rs.getString("key_id") to rs.getLong("n") }
            .list()
            .toMap()
    }

    override fun replace(
        spec: SealedColumns,
        row: SealedColumnsRow,
        values: Map<String, String?>,
    ): Boolean {
        val s = checked(spec)
        val sets = s.columns.joinToString(", ") { "$it = :new_$it" }
        val same = s.columns.joinToString(" and ") { "$it is not distinct from :old_$it" }
        var statement =
            jdbc
                .sql("update ${s.table} set $sets where ${s.id} = cast(:id as ${s.idType}) and $same")
                .param("id", row.id)
        s.columns.forEach { statement = statement.param("new_$it", values[it]).param("old_$it", row.values[it]) }
        return statement.update() == 1
    }

    private fun checked(spec: SealedColumns): SealedColumns {
        require(spec in SealedColumnSpecs.ALL) { "unknown sealed table" }
        return spec
    }
}
