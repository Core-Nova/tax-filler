package bg.taxfiller.messaging

import io.nats.client.Connection
import io.nats.client.JetStreamApiException
import io.nats.client.Message
import io.nats.client.Nats
import io.nats.client.Options
import io.nats.client.PullSubscribeOptions
import io.nats.client.api.AckPolicy
import io.nats.client.api.ConsumerConfiguration
import io.nats.client.api.StorageType
import io.nats.client.api.StreamConfiguration
import org.slf4j.LoggerFactory
import java.io.IOException
import java.time.Duration
import javax.sql.DataSource

/** One delivered message, as handlers see it. Never log [data]: events can carry personal data. */
class Event(
    val subject: String,
    val data: ByteArray,
    /** Value of the `Nats-Msg-Id` header, when the publisher set one. */
    val messageId: String?,
    /** 1 on the first delivery. */
    val deliveries: Long,
) {
    /** The payload's `schemaVersion` after upcasting (PV15); 1 when it declares none. */
    val schemaVersion: Int get() = EventVersions.of(data)
}

/** Remembers which events were handled, so a redelivery is acknowledged without running again. */
interface IdempotencyStore {
    /** True the first time [id] is seen; false when it was seen before. */
    fun firstTime(id: String): Boolean

    /** Forgets [id] again, after a handler failed, so the retry runs. */
    fun forget(id: String)
}

/** For tests and single-process use. */
class InMemoryIdempotencyStore : IdempotencyStore {
    private val seen =
        java.util.concurrent.ConcurrentHashMap
            .newKeySet<String>()

    override fun firstTime(id: String): Boolean = seen.add(id)

    override fun forget(id: String) {
        seen.remove(id)
    }
}

/**
 * Idempotency in a table the service owns, created by the service's own migration:
 * `create table processed_event (id text primary key, processed_at timestamptz not null default now())`.
 */
class JdbcIdempotencyStore(
    private val dataSource: DataSource,
    private val table: String = "processed_event",
) : IdempotencyStore {
    init {
        require(Regex("^[a-z_][a-z0-9_]{0,62}$").matches(table)) { "invalid table name" }
    }

    override fun firstTime(id: String): Boolean =
        dataSource.connection.use { c ->
            c.prepareStatement("insert into $table (id) values (?) on conflict (id) do nothing").use {
                it.setString(1, id)
                it.executeUpdate() == 1
            }
        }

    override fun forget(id: String) {
        dataSource.connection.use { c ->
            c.prepareStatement("delete from $table where id = ?").use {
                it.setString(1, id)
                it.executeUpdate()
            }
        }
    }
}

/**
 * This service's NATS user (P06a): read from `NATS_USER` and `NATS_PASSWORD`. Without a user the client connects
 * anonymously (docker compose: the development server maps anonymous clients to an unrestricted user). With one, the
 * reply inbox is `_INBOX.<user>.`, the only inbox the server lets this user subscribe to (deploy/README.md "NATS users").
 */
data class NatsCredentials(
    val user: String?,
    val password: String?,
) {
    val inboxPrefix: String? get() = user?.let { "_INBOX.$it" }

    override fun toString(): String = "NatsCredentials(user=$user)"

    companion object {
        val NONE = NatsCredentials(null, null)

        fun fromEnvironment(env: (String) -> String? = System::getenv): NatsCredentials =
            NatsCredentials(env("NATS_USER")?.ifBlank { null }, env("NATS_PASSWORD")?.ifBlank { null })
    }
}

object Bus {
    /**
     * Connects with unlimited reconnects; the client buffers publishes while the server is away. OP19: a failed first
     * connect and every later disconnect are counted under the client [name] ([MessagingMetrics]).
     */
    fun connect(
        url: String,
        name: String,
        credentials: NatsCredentials = NatsCredentials.fromEnvironment(),
        metrics: MessagingMetrics = MessagingMeters,
    ): Connection =
        try {
            Nats.connect(options(url, name, credentials, metrics))
        } catch (e: IOException) {
            metrics.natsConnectFailed(name)
            throw e
        }

    /** The connection options; with a user, its password and its own reply inbox. */
    fun options(
        url: String,
        name: String,
        credentials: NatsCredentials,
        metrics: MessagingMetrics = MessagingMeters,
    ): Options {
        val builder =
            Options
                .Builder()
                .server(url)
                .connectionName(name)
                .maxReconnects(-1)
                .reconnectWait(Duration.ofSeconds(1))
                .connectionTimeout(Duration.ofSeconds(5))
                .connectionListener(NatsConnectionMeter(name, metrics))
        val user = credentials.user ?: return builder.build()
        return builder
            .userInfo(user, credentials.password.orEmpty())
            .inboxPrefix(credentials.inboxPrefix)
            .build()
    }

    /** Creates the stream when it does not exist yet; an existing stream is left as its owner made it. */
    fun ensureStream(
        connection: Connection,
        name: String,
        subjects: List<String>,
        maxAge: Duration = Duration.ofDays(7),
    ) {
        val jsm = connection.jetStreamManagement()
        try {
            jsm.getStreamInfo(name)
        } catch (e: JetStreamApiException) {
            if (e.apiErrorCode != STREAM_NOT_FOUND) throw e
            jsm.addStream(
                StreamConfiguration
                    .builder()
                    .name(name)
                    .subjects(subjects)
                    .storageType(StorageType.File)
                    .duplicateWindow(Duration.ofSeconds(120))
                    .maxAge(maxAge)
                    .build(),
            )
        }
    }

    private const val STREAM_NOT_FOUND = 10059
}

data class ConsumerSettings(
    val stream: String,
    val durable: String,
    val filterSubject: String,
    /** Deliveries before the message is given up on (terminated). */
    val maxDeliveries: Int = 5,
    /** Wait before redelivery after a failed attempt: the n-th failure waits the n-th entry, the last repeats. */
    val backoff: List<Duration> = listOf(Duration.ofSeconds(1), Duration.ofSeconds(5), Duration.ofSeconds(30), Duration.ofMinutes(2)),
    val ackWait: Duration = Duration.ofSeconds(30),
    val batchSize: Int = 10,
    val fetchWait: Duration = Duration.ofSeconds(1),
)

/**
 * A durable pull consumer on one subject. A message is acknowledged only after [handler] returned.
 * A handler that throws gets the message back after a backoff; after [ConsumerSettings.maxDeliveries]
 * deliveries the message is terminated and [onGiveUp] is told (log without the payload).
 * With an [idempotency] store, a message whose id was already handled is acknowledged and skipped.
 * [upcasters] (PV15) bring an older payload up to the version the handler knows before it runs.
 */
class DurableConsumer(
    private val connection: Connection,
    private val settings: ConsumerSettings,
    private val idempotency: IdempotencyStore? = null,
    /** The idempotency key of a message; defaults to its `Nats-Msg-Id`. A null key means no idempotency check. */
    private val idOf: (Event) -> String? = { it.messageId },
    private val onGiveUp: (Event, Throwable) -> Unit = { e, t ->
        LoggerFactory.getLogger(DurableConsumer::class.java).error(
            "gave up on message subject={} deliveries={} error={}",
            e.subject,
            e.deliveries,
            t.javaClass.simpleName,
        )
    },
    private val upcasters: Upcasters = Upcasters.NONE,
    private val handler: (Event) -> Unit,
) : AutoCloseable {
    private val log = LoggerFactory.getLogger(DurableConsumer::class.java)

    /** OP19: the consumer's backlog in the stream, sampled every 30 s on the fetch thread. */
    private val lag = ConsumerLagSampler(settings.stream, settings.durable)

    @Volatile private var running = false
    private var thread: Thread? = null

    @Synchronized
    fun start(): DurableConsumer {
        if (running) return this
        running = true
        thread =
            Thread(::loop, "nats-consumer-${settings.durable}").also {
                it.isDaemon = true
                it.start()
            }
        return this
    }

    @Synchronized
    override fun close() {
        running = false
        thread?.interrupt()
        thread?.join(5_000)
        thread = null
    }

    @Suppress("TooGenericExceptionCaught") // the fetch loop must survive any failure and retry
    private fun loop() {
        while (running) {
            try {
                val js = connection.jetStream()
                val config =
                    ConsumerConfiguration
                        .builder()
                        .durable(settings.durable)
                        .filterSubject(settings.filterSubject)
                        .ackPolicy(AckPolicy.Explicit)
                        .ackWait(settings.ackWait)
                        .maxDeliver(settings.maxDeliveries.toLong())
                        .build()
                val sub =
                    js.subscribe(
                        settings.filterSubject,
                        PullSubscribeOptions
                            .builder()
                            .stream(settings.stream)
                            .configuration(config)
                            .build(),
                    )
                while (running) {
                    sub.fetch(settings.batchSize, settings.fetchWait).forEach(::process)
                    lag.sample { sub.consumerInfo }
                }
            } catch (_: InterruptedException) {
                return
            } catch (e: Exception) {
                if (!running) return
                // typically: server away or stream not there yet; the client reconnects, we rebind
                log.warn("consumer {} will retry: {}", settings.durable, e.javaClass.simpleName)
                try {
                    Thread.sleep(2_000)
                } catch (_: InterruptedException) {
                    return
                }
            }
        }
    }

    @Suppress("TooGenericExceptionCaught") // any handler failure means redelivery, then give-up after the last attempt
    internal fun process(msg: Message) {
        val deliveries = msg.metaData().deliveredCount()
        val data = upcasters.apply(msg.subject, msg.data)
        val event = Event(msg.subject, data, msg.headers?.getFirst("Nats-Msg-Id"), deliveries)
        val id = idOf(event)
        val store = if (id != null) idempotency else null
        if (store != null && id != null && !store.firstTime(id)) {
            msg.ackSync(ACK_TIMEOUT)
            return
        }
        try {
            handler(event)
        } catch (t: Exception) {
            DeliveryFailures.failed(t, DeliveryFailure(DeliveryFailure.CONSUMER, settings.durable, event.subject, deliveries))
            if (store != null && id != null) store.forget(id)
            if (deliveries >= settings.maxDeliveries) {
                msg.term()
                onGiveUp(event, t)
            } else {
                msg.nakWithDelay(settings.backoff[minOf(deliveries.toInt(), settings.backoff.size) - 1])
            }
            return
        }
        msg.ackSync(ACK_TIMEOUT)
    }

    private companion object {
        val ACK_TIMEOUT: Duration = Duration.ofSeconds(5)
    }
}
