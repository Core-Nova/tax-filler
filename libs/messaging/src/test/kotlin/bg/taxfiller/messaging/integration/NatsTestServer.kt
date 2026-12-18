package bg.taxfiller.messaging.integration

import bg.taxfiller.messaging.Bus
import bg.taxfiller.messaging.NatsCredentials
import bg.taxfiller.messaging.StreamSpec
import io.nats.client.Connection
import io.nats.client.Nats
import org.junit.jupiter.api.Assumptions.assumeTrue
import java.time.Duration
import java.util.concurrent.CopyOnWriteArrayList

/**
 * The real NATS server of `pnpm infra:up` for the integration tests (TP04g). `NATS_URL` (default `nats://localhost:4222`);
 * `NATS_USER` / `NATS_PASSWORD` as services use them, anonymous (the compose `dev` user) when unset. Each test gets
 * unique stream, subject and consumer names from [Names] and [cleanup] deletes what it created. Never prints credentials.
 */
class NatsTestServer {
    val url: String = System.getenv("NATS_URL")?.ifBlank { null } ?: "nats://localhost:4222"
    private val connections = CopyOnWriteArrayList<Connection>()
    private val streams = CopyOnWriteArrayList<String>()
    val names = Names()

    /** Names unique to one test run, so parallel runs and leftovers never collide. */
    class Names {
        private val tag =
            java.lang.Long
                .toString(System.nanoTime(), 36)
                .takeLast(8) + (0..999).random()
        val stream = "ITMSG$tag".uppercase()
        val subjectRoot = "itmsg.$tag"

        fun subject(leaf: String) = "$subjectRoot.$leaf"

        fun durable(leaf: String) = "it-$tag-$leaf"

        val spec get() = StreamSpec(stream, listOf("$subjectRoot.>"), Duration.ofHours(1))
    }

    /** Skips the test (JUnit assumption) when the server is not reachable or refuses the credentials. */
    fun requireServer() {
        val reason = unreachableReason()
        assumeTrue(reason == null, "NATS not available at $url: $reason")
    }

    private fun unreachableReason(): String? =
        try {
            Bus.connect(url, "it-probe").use { it.jetStreamManagement().getAccountStatistics() }
            null
        } catch (e: Exception) {
            e.javaClass.simpleName
        }

    /** A connection through the lib's [Bus] with the environment's credentials; closed by [cleanup]. */
    fun connect(name: String): Connection = Bus.connect(url, name).also { connections.add(it) }

    /** A connection as one named NATS user (development password from infra/nats/nats.conf); null when refused. */
    fun connectAs(user: String): Connection? =
        try {
            val credentials = NatsCredentials(user, "dev-nats-$user")
            Nats.connect(Bus.options(url, "it-$user", credentials)).also { connections.add(it) }
        } catch (_: Exception) {
            null
        }

    /** Creates this test's stream and remembers it for [cleanup]. */
    fun createStream(nc: Connection) {
        Bus.ensureStream(nc, names.stream, names.spec.subjects, names.spec.maxAge)
        streams.add(names.stream)
    }

    /** Deletes the streams (their consumers go with them) and closes every connection. */
    fun cleanup() {
        val nc = runCatching { Bus.connect(url, "it-cleanup") }.getOrNull()
        if (nc != null) {
            streams.forEach { runCatching { nc.jetStreamManagement().deleteStream(it) } }
            nc.close()
        }
        connections.forEach { runCatching { it.close() } }
        connections.clear()
        streams.clear()
    }
}
