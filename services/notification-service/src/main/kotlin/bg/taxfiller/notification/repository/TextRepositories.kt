package bg.taxfiller.notification.repository

import bg.taxfiller.notification.model.Channel
import bg.taxfiller.notification.model.TextCostLine
import org.springframework.jdbc.core.simple.JdbcClient
import java.math.BigDecimal
import java.sql.ResultSet
import java.time.Instant
import java.time.OffsetDateTime
import java.time.ZoneOffset
import java.util.UUID

private fun utc(at: Instant): OffsetDateTime = OffsetDateTime.ofInstant(at, ZoneOffset.UTC)

/** The explicit Viber opt-in per account (AF21, `text_preference`); an absent row is "not opted in". */
interface TextPreferenceRepository {
    fun viberOptIn(accountId: UUID): Boolean

    fun setViberOptIn(
        accountId: UUID,
        optIn: Boolean,
        at: Instant,
    )
}

class JdbcTextPreferenceRepository(
    private val jdbc: JdbcClient,
) : TextPreferenceRepository {
    override fun viberOptIn(accountId: UUID): Boolean =
        jdbc
            .sql("select viber_opt_in from text_preference where account_id = ?")
            .param(accountId)
            .query(Boolean::class.java)
            .optional()
            .orElse(false)

    override fun setViberOptIn(
        accountId: UUID,
        optIn: Boolean,
        at: Instant,
    ) {
        jdbc
            .sql(
                "insert into text_preference (account_id, viber_opt_in, updated_at) values (?, ?, ?) " +
                    "on conflict (account_id) do update set viber_opt_in = excluded.viber_opt_in, updated_at = excluded.updated_at",
            ).params(accountId, optIn, utc(at))
            .update()
    }
}

/** Numbers that asked to stop (keyed hashes only, `text_stop`) and the webhook event ids already handled (`text_event`). */
interface TextStopRepository {
    fun isStopped(phoneHash: String): Boolean

    /** Records the stop; a repeat keeps the first time. */
    fun stop(
        phoneHash: String,
        source: String,
        at: Instant,
    )

    /** Lifts the stop (the person opted in again); false when there was none. */
    fun resume(phoneHash: String): Boolean

    /** True the first time the event id is seen; false for a replay. Ids older than [purgeBefore] are forgotten. */
    fun markEventSeen(
        eventId: String,
        at: Instant,
        purgeBefore: Instant,
    ): Boolean
}

class JdbcTextStopRepository(
    private val jdbc: JdbcClient,
) : TextStopRepository {
    override fun isStopped(phoneHash: String): Boolean =
        jdbc
            .sql("select count(*) from text_stop where phone_hash = ?")
            .param(phoneHash)
            .query(Int::class.java)
            .single() > 0

    override fun stop(
        phoneHash: String,
        source: String,
        at: Instant,
    ) {
        jdbc
            .sql("insert into text_stop (phone_hash, source, stopped_at) values (?, ?, ?) on conflict do nothing")
            .params(phoneHash, source, utc(at))
            .update()
    }

    override fun resume(phoneHash: String): Boolean = jdbc.sql("delete from text_stop where phone_hash = ?").param(phoneHash).update() > 0

    override fun markEventSeen(
        eventId: String,
        at: Instant,
        purgeBefore: Instant,
    ): Boolean {
        jdbc.sql("delete from text_event where received_at < ?").param(utc(purgeBefore)).update()
        return jdbc
            .sql("insert into text_event (event_id, received_at) values (?, ?) on conflict do nothing")
            .params(eventId, utc(at))
            .update() == 1
    }
}

/** One row of `text_cost`: money and counts, never an account, a number or a text. */
data class TextCostEntity(
    val id: UUID,
    val firmId: UUID?,
    val channel: Channel,
    val segments: Int,
    val unitPrice: BigDecimal,
    val amount: BigDecimal,
    val currency: String,
    val createdAt: Instant,
)

/** The cost entries of sent texts (AF21) and their monthly sums per firm. */
interface TextCostRepository {
    fun insert(entity: TextCostEntity)

    /** Per channel and currency: messages, parts and amount of [firmId] in [from, until). */
    fun summary(
        firmId: UUID,
        from: Instant,
        until: Instant,
    ): List<TextCostLine>
}

class JdbcTextCostRepository(
    private val jdbc: JdbcClient,
) : TextCostRepository {
    override fun insert(entity: TextCostEntity) {
        jdbc
            .sql(
                "insert into text_cost (id, firm_id, channel, segments, unit_price, amount, currency, created_at) " +
                    "values (?, ?, ?, ?, ?, ?, ?, ?)",
            ).params(
                entity.id,
                entity.firmId,
                entity.channel.code,
                entity.segments,
                entity.unitPrice,
                entity.amount,
                entity.currency,
                utc(entity.createdAt),
            ).update()
    }

    override fun summary(
        firmId: UUID,
        from: Instant,
        until: Instant,
    ): List<TextCostLine> =
        jdbc
            .sql(
                """
                select channel, currency, count(*) as messages, sum(segments) as segments, sum(amount) as amount from text_cost
                 where firm_id = ? and created_at >= ? and created_at < ?
                 group by channel, currency order by channel, currency
                """.trimIndent(),
            ).params(firmId, utc(from), utc(until))
            .query { rs: ResultSet, _: Int -> line(rs) }
            .list()

    private fun line(rs: ResultSet) =
        TextCostLine(
            channel = Channel.fromCode(rs.getString("channel")) ?: Channel.SMS,
            messages = rs.getInt("messages"),
            segments = rs.getInt("segments"),
            amount = rs.getBigDecimal("amount"),
            currency = rs.getString("currency"),
        )
}
