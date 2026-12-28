package bg.taxfiller.messaging

import io.nats.client.Connection
import io.nats.client.JetStreamApiException
import io.nats.client.Nats
import io.nats.client.Options
import io.nats.client.api.StorageType
import io.nats.client.api.StreamConfiguration
import java.io.IOException
import java.time.Duration
import java.time.Instant
import javax.sql.DataSource

/** One delivered message, as handlers see it. Never log [data]: events can carry personal data. */
class Event(
    val subject: String,
    val data: ByteArray,
    /** Value of the `Nats-Msg-Id` header, when the publisher set one. */
    val messageId: String?,
    /** 1 on the first delivery. */
    val deliveries: Long,
    /** When the stream stored the message (the server's clock): for payloads that name no time of their own. */
    val storedAt: Instant? = null,
) {
    /** The payload's `schemaVersion` after upcasting (PV15); 1 when it declares none. */
    val schemaVersion: Int get() = EventVersions.of(data)
}

/**
 * Remembers which events were handled, so a redelivery is acknowledged without running again. An id is remembered only
 * after its handler returned: a crash or a lost database in between means the event runs again, never that it is skipped.
 */
interface IdempotencyStore {
    fun handled(id: String): Boolean

    /** Called after the handler returned; remembering an id twice is fine. */
    fun remember(id: String)
}

/** For tests and single-process use. */
class InMemoryIdempotencyStore : IdempotencyStore {
    private val seen =
        java.util.concurrent.ConcurrentHashMap
            .newKeySet<String>()

    override fun handled(id: String): Boolean = id in seen

    override fun remember(id: String) {
        seen.add(id)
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

    override fun handled(id: String): Boolean =
        dataSource.connection.use { c ->
            c.prepareStatement("select 1 from $table where id = ?").use {
                it.setString(1, id)
                it.executeQuery().use { rows -> rows.next() }
            }
        }

    override fun remember(id: String) {
        dataSource.connection.use { c ->
            c.prepareStatement("insert into $table (id) values (?) on conflict (id) do nothing").use {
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
