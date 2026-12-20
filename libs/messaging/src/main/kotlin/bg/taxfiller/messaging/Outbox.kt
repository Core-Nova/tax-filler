package bg.taxfiller.messaging

import org.slf4j.LoggerFactory
import java.sql.Connection
import java.sql.Timestamp
import java.time.Clock
import java.time.Duration
import java.time.Instant
import java.util.UUID
import javax.sql.DataSource
import kotlin.math.min

/** One outbox row waiting to be published. [payload] is JSON; never log it. */
data class OutboxMessage(
    val id: UUID,
    val subject: String,
    val payload: String,
    val attempts: Int,
)

/** The write side of an outbox, for code that only adds rows (a service with its own outbox repository adapts it). */
fun interface OutboxWriter {
    /** Joins the caller's transaction: the row exists only if that transaction commits. */
    fun add(
        id: UUID,
        subject: String,
        payloadJson: String,
        createdAt: Instant,
    )
}

/**
 * Storage of a transactional outbox: a row is written in the transaction of the change it announces and
 * published by [OutboxRelay] afterwards, so a rolled-back change announces nothing and a committed one is
 * announced at least once.
 */
interface OutboxStore : OutboxWriter {
    /** Due, unpublished rows in creation order, locked so two relays never take the same row. Call inside a transaction. */
    fun claimDue(
        now: Instant,
        limit: Int,
    ): List<OutboxMessage>

    fun markPublished(
        id: UUID,
        at: Instant,
    )

    fun markFailed(
        id: UUID,
        attempts: Int,
        nextAttemptAt: Instant,
    )

    fun purgePublishedBefore(cutoff: Instant): Int

    /** OP19: how many rows wait and how old the oldest is; null when the store cannot tell (then no backlog meter). */
    fun backlog(now: Instant): OutboxBacklog? = null
}

/** OP19: the unpublished rows of an outbox, as counts and an age only. */
data class OutboxBacklog(
    val rows: Long,
    /** Age of the oldest unpublished row; zero when there is none. */
    val oldestAge: Duration,
)

/**
 * [OutboxStore] on a PostgreSQL table the service creates in its own migration:
 *
 * ```
 * create table outbox_event (id uuid primary key, subject text not null, payload jsonb not null,
 *   created_at timestamptz not null default now(), published_at timestamptz,
 *   attempts integer not null default 0, next_attempt_at timestamptz not null default now());
 * ```
 *
 * To join the caller's transaction the service passes a transaction-aware data source (with Spring:
 * `TransactionAwareDataSourceProxy`); every call borrows and closes a connection.
 */
class JdbcOutboxStore(
    private val dataSource: DataSource,
    private val table: String = "outbox_event",
) : OutboxStore {
    init {
        require(Regex("^[a-z_][a-z0-9_]{0,62}$").matches(table)) { "invalid table name" }
    }

    override fun add(
        id: UUID,
        subject: String,
        payloadJson: String,
        createdAt: Instant,
    ) {
        update(
            "insert into $table (id, subject, payload, created_at, next_attempt_at) values (?, ?, ?::jsonb, ?, ?)",
            id,
            subject,
            payloadJson,
            Timestamp.from(createdAt),
            Timestamp.from(createdAt),
        )
    }

    override fun claimDue(
        now: Instant,
        limit: Int,
    ): List<OutboxMessage> = dataSource.connection.use { c -> claim(c, now, limit) }

    private fun claim(
        c: Connection,
        now: Instant,
        limit: Int,
    ): List<OutboxMessage> =
        c
            .prepareStatement(
                "select id, subject, payload::text as payload, attempts from $table " +
                    "where published_at is null and next_attempt_at <= ? order by created_at, id limit ? for update skip locked",
            ).use { st ->
                st.setTimestamp(1, Timestamp.from(now))
                st.setInt(2, limit)
                st.executeQuery().use { rs ->
                    val out = mutableListOf<OutboxMessage>()
                    while (rs.next()) {
                        out +=
                            OutboxMessage(
                                rs.getObject("id", UUID::class.java),
                                rs.getString("subject"),
                                rs.getString("payload"),
                                rs.getInt("attempts"),
                            )
                    }
                    out
                }
            }

    override fun markPublished(
        id: UUID,
        at: Instant,
    ) {
        update("update $table set published_at = ? where id = ?", Timestamp.from(at), id)
    }

    override fun markFailed(
        id: UUID,
        attempts: Int,
        nextAttemptAt: Instant,
    ) {
        update("update $table set attempts = ?, next_attempt_at = ? where id = ?", attempts, Timestamp.from(nextAttemptAt), id)
    }

    override fun purgePublishedBefore(cutoff: Instant): Int =
        update("delete from $table where published_at is not null and published_at < ?", Timestamp.from(cutoff))

    override fun backlog(now: Instant): OutboxBacklog =
        dataSource.connection.use { c ->
            c.prepareStatement("select count(*) as n, min(created_at) as oldest from $table where published_at is null").use { st ->
                st.executeQuery().use { rs ->
                    rs.next()
                    val oldest = rs.getTimestamp("oldest")?.toInstant()
                    OutboxBacklog(rs.getLong("n"), oldest?.let { Duration.between(it, now) } ?: Duration.ZERO)
                }
            }
        }

    private fun update(
        sql: String,
        vararg params: Any,
    ): Int =
        dataSource.connection.use { c ->
            c.prepareStatement(sql).use { st ->
                params.forEachIndexed { i, p -> st.setObject(i + 1, p) }
                st.executeUpdate()
            }
        }
}

/** Runs a block in one database transaction; the service implements it with its transaction manager. */
interface TransactionRunner {
    fun <T> inTransaction(block: () -> T): T
}

/** How the relay batches, backs off and cleans up. */
data class OutboxSettings(
    val batchSize: Int = 50,
    val baseBackoff: Duration = Duration.ofSeconds(5),
    val maxBackoff: Duration = Duration.ofMinutes(15),
    val retention: Duration = Duration.ofDays(7),
    /** OP19: the `outbox` tag of the relay's meters; a fixed word per relay, never data. */
    val name: String = "outbox",
    /** OP19: how often the backlog (count and oldest age) is measured, at most. */
    val backlogEvery: Duration = Duration.ofSeconds(15),
)

/**
 * Publishes due outbox rows with the row id as the message id, so a row published twice (a crash between
 * publish and mark) is dropped by JetStream's de-duplication. A failed row is retried later (doubling from
 * the base, capped); a pass stops at the first failure, as the broker is most likely away. Logs subjects
 * and counts, never a payload.
 */
class OutboxRelay(
    private val store: OutboxStore,
    private val publisher: CommandPublisher,
    private val tx: TransactionRunner,
    private val clock: Clock,
    private val settings: OutboxSettings = OutboxSettings(),
    /** OP01c: told once per failed publish and once per failed pass (not per row it did not try), without a payload. */
    private val failures: DeliveryFailureReporter = DeliveryFailures,
    /** OP19: published and failed counts, and the backlog (rows, oldest age) at most every [OutboxSettings.backlogEvery]. */
    private val metrics: MessagingMetrics = MessagingMeters,
) {
    private val log = LoggerFactory.getLogger(OutboxRelay::class.java)

    @Volatile private var lastBacklog: Instant? = null

    /** One pass; returns how many rows were published. Never throws, so a scheduler keeps calling it. */
    @Suppress("TooGenericExceptionCaught") // the relay must survive any failure and try again on the next run
    fun runOnce(): Int {
        val published =
            try {
                val published = tx.inTransaction { publishDue() }
                tx.inTransaction { store.purgePublishedBefore(clock.instant().minus(settings.retention)) }
                published
            } catch (e: Exception) {
                failures.failed(e, DeliveryFailure(DeliveryFailure.OUTBOX, OUTBOX_NAME, PASS, 0))
                metrics.outboxFailed(settings.name, MessagingMetrics.PASS)
                log.warn("outbox relay pass failed error={}", e.javaClass.simpleName)
                0
            }
        if (published > 0) metrics.outboxPublished(settings.name, published)
        sampleBacklog()
        return published
    }

    /** Measures the backlog when [OutboxSettings.backlogEvery] has passed; a failure (database away) skips the sample. */
    @Suppress("TooGenericExceptionCaught") // a failed measurement must not fail the pass; the pass failure is already told
    private fun sampleBacklog() {
        val now = clock.instant()
        val previous = lastBacklog
        if (previous != null && now.isBefore(previous.plus(settings.backlogEvery))) return
        lastBacklog = now
        try {
            store.backlog(now)?.let { metrics.outboxBacklog(settings.name, it) }
        } catch (e: Exception) {
            log.debug("outbox backlog not measured error={}", e.javaClass.simpleName)
        }
    }

    @Suppress("TooGenericExceptionCaught") // any publish failure is recorded and retried with backoff
    private fun publishDue(): Int {
        var published = 0
        for (row in store.claimDue(clock.instant(), settings.batchSize)) {
            try {
                publisher.publish(row.subject, row.id.toString(), row.payload.toByteArray(Charsets.UTF_8))
            } catch (e: Exception) {
                failures.failed(e, DeliveryFailure(DeliveryFailure.OUTBOX, OUTBOX_NAME, row.subject, row.attempts + 1L))
                metrics.outboxFailed(settings.name, MessagingMetrics.PUBLISH)
                store.markFailed(row.id, row.attempts + 1, clock.instant().plus(backoff(row.attempts)))
                log.warn(
                    "outbox event not published subject={} attempts={} error={}",
                    row.subject,
                    row.attempts + 1,
                    e.javaClass.simpleName,
                )
                break
            }
            store.markPublished(row.id, clock.instant())
            published++
        }
        return published
    }

    /** `base * 2^attempts`, never above the cap. */
    fun backoff(attempts: Int): Duration {
        val factor = 1L shl min(attempts, MAX_SHIFT)
        return Duration.ofMillis(min(settings.baseBackoff.toMillis() * factor, settings.maxBackoff.toMillis()))
    }

    private companion object {
        const val MAX_SHIFT = 20
        const val OUTBOX_NAME = "outbox"
        const val PASS = "pass"
    }
}
