package bg.taxfiller.accounting.client

import com.fasterxml.jackson.databind.JsonNode
import com.sun.net.httpserver.HttpServer
import java.net.InetSocketAddress

/** Another service on a free local port: gives [answer] to every request and keeps what it was asked. */
internal class StubServer {
    @Volatile var answer: Pair<Int, String> = 404 to "{}"

    @Volatile var path: String? = null

    @Volatile var body: String = ""

    @Volatile var authorization: String? = null

    private val server =
        HttpServer.create(InetSocketAddress("127.0.0.1", 0), 0).also { http ->
            http.createContext("/") { exchange ->
                path = exchange.requestURI.path
                body = String(exchange.requestBody.readAllBytes())
                authorization = exchange.requestHeaders.getFirst("Authorization")
                val (status, text) = answer
                val bytes = text.toByteArray()
                exchange.responseHeaders.add("Content-Type", if (status < BAD_REQUEST) "application/json" else "application/problem+json")
                exchange.sendResponseHeaders(status, bytes.size.toLong())
                exchange.responseBody.use { it.write(bytes) }
            }
            http.start()
        }

    val port: Int get() = server.address.port

    fun stop() = server.stop(0)

    private companion object {
        const val BAD_REQUEST = 400
    }
}

/**
 * The fields of a sent body that are null: always none. The contracts let an optional field be left out, not be null, and
 * tax-engine refuses such a request (a company without branches could not get its return).
 */
internal fun nullsIn(
    node: JsonNode,
    path: String = "",
): List<String> =
    when {
        node.isNull -> listOf(path)
        node.isArray -> node.flatMapIndexed { i, item -> nullsIn(item, "$path[$i]") }
        else -> node.properties().flatMap { (name, value) -> nullsIn(value, "$path.$name") }
    }
