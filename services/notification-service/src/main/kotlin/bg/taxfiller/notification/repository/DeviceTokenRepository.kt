package bg.taxfiller.notification.repository

import bg.taxfiller.notification.entity.DeviceTokenEntity
import org.springframework.jdbc.core.simple.JdbcClient
import java.sql.ResultSet
import java.sql.Timestamp
import java.time.Instant
import java.util.UUID

/** Device tokens for push, sealed at rest. */
interface DeviceTokenRepository {
    fun findByIndex(tokenIndex: String): DeviceTokenEntity?

    /** The device whose index is one of [tokenIndexes] (the token's index under every configured key, P07). */
    fun findByAnyIndex(tokenIndexes: Collection<String>): DeviceTokenEntity?

    fun forAccount(accountId: UUID): List<DeviceTokenEntity>

    fun insert(token: DeviceTokenEntity)

    /** Gives the device to [accountId] (it may have changed hands) and records that it was seen. */
    fun refresh(
        id: UUID,
        accountId: UUID,
        platform: String,
        at: Instant,
    )

    /** Removes [id] when it belongs to [accountId]; false when there was no such device of theirs. */
    fun delete(
        id: UUID,
        accountId: UUID,
    ): Boolean

    fun deleteAll(ids: Collection<UUID>)
}

class JdbcDeviceTokenRepository(
    private val jdbc: JdbcClient,
) : DeviceTokenRepository {
    override fun findByIndex(tokenIndex: String): DeviceTokenEntity? =
        jdbc
            .sql("select * from device_token where token_index = ?")
            .param(tokenIndex)
            .query(::map)
            .optional()
            .orElse(null)

    override fun findByAnyIndex(tokenIndexes: Collection<String>): DeviceTokenEntity? =
        if (tokenIndexes.isEmpty()) {
            null
        } else {
            jdbc
                .sql("select * from device_token where token_index in (:indexes) order by last_seen_at desc, id limit 1")
                .param("indexes", tokenIndexes.toList())
                .query(::map)
                .optional()
                .orElse(null)
        }

    override fun forAccount(accountId: UUID): List<DeviceTokenEntity> =
        jdbc
            .sql("select * from device_token where account_id = ? order by registered_at, id")
            .param(accountId)
            .query(::map)
            .list()

    override fun insert(token: DeviceTokenEntity) {
        jdbc
            .sql(
                """
                insert into device_token (id, account_id, token_index, token_sealed, key_id, platform, registered_at, last_seen_at)
                values (?, ?, ?, ?, ?, ?, ?, ?)
                """.trimIndent(),
            ).params(
                token.id,
                token.accountId,
                token.tokenIndex,
                token.tokenSealed,
                token.keyId,
                token.platform,
                Timestamp.from(token.registeredAt),
                Timestamp.from(token.lastSeenAt),
            ).update()
    }

    override fun refresh(
        id: UUID,
        accountId: UUID,
        platform: String,
        at: Instant,
    ) {
        jdbc
            .sql("update device_token set account_id = ?, platform = ?, last_seen_at = ? where id = ?")
            .params(accountId, platform, Timestamp.from(at), id)
            .update()
    }

    override fun delete(
        id: UUID,
        accountId: UUID,
    ): Boolean = jdbc.sql("delete from device_token where id = ? and account_id = ?").params(id, accountId).update() == 1

    override fun deleteAll(ids: Collection<UUID>) {
        ids.forEach { jdbc.sql("delete from device_token where id = ?").param(it).update() }
    }

    private fun map(
        rs: ResultSet,
        @Suppress("UNUSED_PARAMETER") row: Int,
    ) = DeviceTokenEntity(
        id = rs.getObject("id", UUID::class.java),
        accountId = rs.getObject("account_id", UUID::class.java),
        tokenIndex = rs.getString("token_index"),
        tokenSealed = rs.getString("token_sealed"),
        keyId = rs.getString("key_id"),
        platform = rs.getString("platform"),
        registeredAt = rs.getTimestamp("registered_at").toInstant(),
        lastSeenAt = rs.getTimestamp("last_seen_at").toInstant(),
    )
}
