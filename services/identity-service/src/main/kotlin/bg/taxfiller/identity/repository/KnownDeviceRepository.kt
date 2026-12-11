package bg.taxfiller.identity.repository

import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.stereotype.Repository
import java.time.Instant
import java.time.OffsetDateTime
import java.time.ZoneOffset
import java.util.UUID

/** Hashes of the coarse devices an account has signed in from. */
@Repository
class KnownDeviceRepository(
    private val jdbc: JdbcClient,
) {
    /** Remembers the device; returns true when it was not known before and the account already had another one. */
    fun remember(
        userId: UUID,
        deviceHash: String,
        at: Instant,
    ): Boolean {
        val hadOthers =
            jdbc
                .sql("select count(*) from known_device where user_id = ?")
                .param(userId)
                .query(Long::class.java)
                .single() > 0
        val inserted =
            jdbc
                .sql("insert into known_device (user_id, device_hash, first_seen) values (?, ?, ?) on conflict do nothing")
                .params(userId, deviceHash, OffsetDateTime.ofInstant(at, ZoneOffset.UTC))
                .update()
        return inserted == 1 && hadOthers
    }
}
