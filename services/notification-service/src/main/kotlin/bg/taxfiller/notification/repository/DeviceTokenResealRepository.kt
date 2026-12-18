package bg.taxfiller.notification.repository

import bg.taxfiller.notification.entity.SealedDeviceToken
import org.springframework.jdbc.core.simple.JdbcClient
import java.util.UUID

/** What the device-token re-seal job (P07) reads and writes; tokens stay sealed here. */
interface DeviceTokenResealRepository {
    /** Up to [limit] devices after [after] (null: from the start) whose token is not sealed with [activeKeyId], by id. */
    fun due(
        activeKeyId: String,
        after: SealedDeviceToken?,
        limit: Int,
    ): List<SealedDeviceToken>

    /** Devices per key id. */
    fun usage(): Map<String, Long>

    /** Replaces the sealed token and its index of [row] only if it still holds what was read; false otherwise. */
    fun replace(
        row: SealedDeviceToken,
        keyId: String,
        sealed: String,
        index: String,
    ): Boolean
}

class JdbcDeviceTokenResealRepository(
    private val jdbc: JdbcClient,
) : DeviceTokenResealRepository {
    override fun due(
        activeKeyId: String,
        after: SealedDeviceToken?,
        limit: Int,
    ): List<SealedDeviceToken> =
        jdbc
            .sql("select id, key_id, token_sealed from device_token where key_id <> ? and id > ? order by id limit ?")
            .params(activeKeyId, after?.id ?: UUID(0L, 0L), limit)
            .query {
                    rs,
                    _,
                ->
                SealedDeviceToken(rs.getObject("id", UUID::class.java), rs.getString("key_id"), rs.getString("token_sealed"))
            }.list()

    override fun usage(): Map<String, Long> =
        jdbc
            .sql("select key_id, count(*) as n from device_token group by key_id")
            .query { rs, _ -> rs.getString("key_id") to rs.getLong("n") }
            .list()
            .toMap()

    override fun replace(
        row: SealedDeviceToken,
        keyId: String,
        sealed: String,
        index: String,
    ): Boolean =
        jdbc
            .sql(
                "update device_token set key_id = ?, token_sealed = ?, token_index = ? " +
                    "where id = ? and key_id = ? and token_sealed = ?",
            ).params(keyId, sealed, index, row.id, row.keyId, row.tokenSealed)
            .update() == 1
}
