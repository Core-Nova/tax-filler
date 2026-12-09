package bg.taxfiller.conversation

import bg.taxfiller.conversation.client.HttpRecordReads
import bg.taxfiller.conversation.model.Caller
import bg.taxfiller.conversation.model.RecordOwnerUnavailableException
import bg.taxfiller.conversation.model.RecordReference
import com.sun.net.httpserver.HttpServer
import io.kotest.assertions.throwables.shouldThrow
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.AfterEach
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test
import java.net.InetSocketAddress
import java.util.UUID
import java.util.concurrent.ConcurrentHashMap

/** The owner check over HTTP: the caller's token forwarded, the client group read from the envelope, refusals and outages. */
class HttpRecordReadsTest {
    private lateinit var server: HttpServer
    private val answers = ConcurrentHashMap<String, Pair<Int, String>>()
    private val tokens = ConcurrentHashMap<String, String>()
    private val caller = Caller(null, UUID.randomUUID())

    @BeforeEach
    fun start() {
        server = HttpServer.create(InetSocketAddress("127.0.0.1", 0), 0)
        server.createContext("/v1/jobs/") { exchange ->
            val id = exchange.requestURI.path.substringAfterLast('/')
            tokens[id] = exchange.requestHeaders.getFirst("Authorization").orEmpty()
            val (status, body) = answers[id] ?: (404 to "{}")
            val bytes = body.toByteArray()
            exchange.responseHeaders.add("Content-Type", "application/json")
            exchange.sendResponseHeaders(status, bytes.size.toLong())
            exchange.responseBody.use { it.write(bytes) }
        }
        server.start()
    }

    @AfterEach
    fun stop() = server.stop(0)

    private fun reads(): HttpRecordReads {
        val base = "http://127.0.0.1:${server.address.port}/v1/jobs"
        return HttpRecordReads(HttpRecordReads.parse(listOf("work:job=$base", "broken", "work:task=ftp://example.test")))
    }

    @Test
    fun `a record the owner shows is readable, with its client group, and the caller's token is forwarded`() {
        val id = UUID.randomUUID()
        val client = UUID.randomUUID()
        answers[id.toString()] = 200 to """{"id":"$id","data":{"clientId":"$client"}}"""
        reads().readable(caller, RecordReference("work", "job", id), "token-1")?.clientId shouldBe client
        tokens[id.toString()] shouldBe "Bearer token-1"
    }

    @Test
    fun `a refusal or a missing record is not readable, an outage is 503, and an unlisted kind is not readable`() {
        val refused = UUID.randomUUID()
        answers[refused.toString()] = 403 to "{}"
        reads().readable(caller, RecordReference("work", "job", refused), null) shouldBe null
        reads().readable(caller, RecordReference("work", "job", UUID.randomUUID()), null) shouldBe null
        val failing = UUID.randomUUID()
        answers[failing.toString()] = 500 to "{}"
        shouldThrow<RecordOwnerUnavailableException> { reads().readable(caller, RecordReference("work", "job", failing), null) }
        reads().readable(caller, RecordReference("work", "task", UUID.randomUUID()), null) shouldBe null
        reads().readable(caller, RecordReference("billing", "invoice", UUID.randomUUID()), null) shouldBe null
    }

    @Test
    fun `references parse only in the service, type and id form`() {
        val id = UUID.randomUUID()
        RecordReference.parse("work:job:$id") shouldBe RecordReference("work", "job", id)
        RecordReference.parse("conversation:triage-item:$id")?.type shouldBe "triage-item"
        RecordReference.parse("Work:job:$id") shouldBe null
        RecordReference.parse("work:job") shouldBe null
        RecordReference.parse(null) shouldBe null
    }
}
