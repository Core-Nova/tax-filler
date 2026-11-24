package bg.taxfiller.identity.repository

import bg.taxfiller.identity.entity.SigningKeyEntity
import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.stereotype.Repository
import java.sql.ResultSet
import java.time.Instant
import java.time.OffsetDateTime
import java.time.ZoneOffset

private fun utc(at: Instant): OffsetDateTime = OffsetDateTime.ofInstant(at, ZoneOffset.UTC)

private fun ResultSet.instant(column: String): Instant? = getObject(column, OffsetDateTime::class.java)?.toInstant()

/** Rows of `signing_key`. Every method that changes rows is meant to run inside a transaction that holds [lockRotation]. */
@Repository
class SigningKeyRepository(
    private val jdbc: JdbcClient,
) {
    /** Serializes key changes of all replicas until the surrounding transaction ends. */
    fun lockRotation() {
        jdbc
            .sql("select pg_advisory_xact_lock(?)")
            .param(ROTATION_LOCK)
            .query { _, _ -> 0 }
            .list()
    }

    fun findAll(): List<SigningKeyEntity> = jdbc.sql("select * from signing_key order by created_at, kid").query { rs, _ -> map(rs) }.list()

    /** The keys that belong in the JWKS: published (waiting or in overlap) and active. */
    fun findServed(): List<SigningKeyEntity> =
        jdbc
            .sql("select * from signing_key where state in ('published', 'active') order by created_at, kid")
            .query { rs, _ -> map(rs) }
            .list()

    fun insert(key: SigningKeyEntity) {
        jdbc
            .sql(
                """
                insert into signing_key (kid, algorithm, state, public_jwk, private_key_enc, created_at, activate_at, activated_at)
                values (?, ?, ?, ?, ?, ?, ?, ?)
                """.trimIndent(),
            ).params(
                key.kid,
                key.algorithm,
                key.state,
                key.publicJwk,
                key.privateKeyEnc,
                utc(key.createdAt),
                key.activateAt?.let(::utc),
                key.activatedAt?.let(::utc),
            ).update()
    }

    fun activate(
        kid: String,
        at: Instant,
    ) {
        jdbc
            .sql("update signing_key set state = 'active', activated_at = ?, retire_at = null where kid = ?")
            .params(utc(at), kid)
            .update()
    }

    /** The active key hands over: it stays in the JWKS until [retireAt]. */
    fun demote(
        kid: String,
        retireAt: Instant,
    ) {
        jdbc.sql("update signing_key set state = 'published', retire_at = ? where kid = ?").params(utc(retireAt), kid).update()
    }

    /** Takes the key out of the JWKS and drops its private half. */
    fun retire(
        kid: String,
        at: Instant,
    ) {
        jdbc
            .sql("update signing_key set state = 'retired', retired_at = ?, private_key_enc = null where kid = ?")
            .params(utc(at), kid)
            .update()
    }

    private fun map(rs: ResultSet) =
        SigningKeyEntity(
            kid = rs.getString("kid"),
            algorithm = rs.getString("algorithm"),
            state = rs.getString("state"),
            publicJwk = rs.getString("public_jwk"),
            privateKeyEnc = rs.getString("private_key_enc"),
            createdAt = requireNotNull(rs.instant("created_at")),
            activateAt = rs.instant("activate_at"),
            activatedAt = rs.instant("activated_at"),
            retireAt = rs.instant("retire_at"),
            retiredAt = rs.instant("retired_at"),
        )

    private companion object {
        const val ROTATION_LOCK = 7_310_001L
    }
}
