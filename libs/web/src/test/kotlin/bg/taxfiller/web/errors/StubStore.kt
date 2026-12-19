package bg.taxfiller.web.errors

import com.sun.net.httpserver.HttpServer
import java.net.InetSocketAddress
import java.util.concurrent.Executors
import java.util.concurrent.LinkedBlockingQueue
import java.util.concurrent.TimeUnit

/** One request the stub GlitchTip received. */
data class Received(
    val path: String,
    val headers: Map<String, String>,
    val body: String,
)

/**
 * A local stand-in for GlitchTip's store endpoint on a free port of 127.0.0.1 (never a real endpoint). [status] and
 * [delayMillis] decide how it answers.
 */
class StubStore : AutoCloseable {
    val received = LinkedBlockingQueue<Received>()

    @Volatile var status = 200

    @Volatile var delayMillis = 0L

    private val pool = Executors.newCachedThreadPool()

    private val server: HttpServer = HttpServer.create(InetSocketAddress("127.0.0.1", 0), 0)

    init {
        server.createContext("/") { exchange ->
            val headers = exchange.requestHeaders.mapValues { (_, v) -> v.joinToString(",") }.mapKeys { (k, _) -> k.lowercase() }
            received.add(Received(exchange.requestURI.path, headers, String(exchange.requestBody.readAllBytes(), Charsets.UTF_8)))
            // test-quality: allow-sleep the stub deliberately simulates a slow endpoint so the tests can prove the timeout
            if (delayMillis > 0) Thread.sleep(delayMillis)
            exchange.sendResponseHeaders(status, -1)
            exchange.close()
        }
        server.executor = pool
        server.start()
    }

    val port: Int get() = server.address.port

    fun dsn(project: String = "7"): String = "http://publickey0001@127.0.0.1:$port/$project"

    /** The next request within [seconds], or null. */
    fun next(seconds: Long = 5): Received? = received.poll(seconds, TimeUnit.SECONDS)

    override fun close() {
        server.stop(0)
        pool.shutdownNow()
    }
}
