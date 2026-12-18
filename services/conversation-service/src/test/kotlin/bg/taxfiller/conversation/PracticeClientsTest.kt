package bg.taxfiller.conversation

import bg.taxfiller.contracts.practice.PracticeRestClient
import bg.taxfiller.conversation.client.HttpClientNames
import bg.taxfiller.conversation.client.HttpContactDirectory
import bg.taxfiller.security.service.ClientCredentialsTokens
import bg.taxfiller.security.service.HttpTokenEndpoint
import bg.taxfiller.security.service.ServiceClientCredentials
import com.sun.net.httpserver.HttpExchange
import com.sun.net.httpserver.HttpServer
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.AfterEach
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test
import org.springframework.web.client.RestClient
import java.net.InetSocketAddress
import java.util.UUID

/** The two reads of practice-service (names with the caller's token, sender match with the machine token) over the generated client. */
class PracticeClientsTest {
    private lateinit var server: HttpServer
    private val auth = mutableListOf<String?>()
    private val bodies = mutableListOf<String>()
    private var status = 200
    private var answer = "{}"
    private val client = UUID.randomUUID()
    private val entity = UUID.randomUUID()
    private val contact = UUID.randomUUID()
    private val firm = UUID.randomUUID()

    private fun reply(
        exchange: HttpExchange,
        body: String,
    ) {
        auth.add(exchange.requestHeaders.getFirst("Authorization"))
        bodies.add(exchange.requestBody.readAllBytes().decodeToString())
        val bytes = body.toByteArray()
        exchange.responseHeaders.add("Content-Type", "application/json")
        exchange.sendResponseHeaders(status, bytes.size.toLong())
        exchange.responseBody.use { it.write(bytes) }
    }

    @BeforeEach
    fun start() {
        server = HttpServer.create(InetSocketAddress("127.0.0.1", 0), 0)
        server.createContext("/token") { reply(it, """{"access_token":"machine","expires_in":300}""") }
        server.createContext("/v1/clients/") { reply(it, if (status == 200) group("Acme Ltd") else answer) }
        server.createContext("/v1/entities/") { reply(it, if (status == 200) entity("Acme Trade") else answer) }
        server.createContext("/v1/internal/contact-matches") { reply(it, answer) }
        server.start()
    }

    @AfterEach
    fun stop() = server.stop(0)

    private fun practice() = PracticeRestClient(RestClient.builder().baseUrl("http://127.0.0.1:${server.address.port}").build())

    private fun group(name: String) =
        """{"id":"$client","type":"client","version":1,"firmId":"$firm","data":{"name":"$name","kind":"company"},""" +
            """"status":{"key":"active"},"actions":[],"lock":null}"""

    private fun entity(name: String) =
        """{"id":"$entity","type":"entity","version":1,"firmId":"$firm","data":{"clientId":"$client","name":"$name",""" +
            """"entityKind":"company"},"status":{"key":"active"},"actions":[],"lock":null}"""

    private fun directory() =
        HttpContactDirectory(
            practice(),
            ClientCredentialsTokens(
                HttpTokenEndpoint("http://127.0.0.1:${server.address.port}/token"),
                ServiceClientCredentials("c", "s"),
                "contacts:match",
            ),
        )

    private fun match(
        client: UUID,
        entity: UUID?,
    ) = """{"clientId":"$client","contactId":"$contact"${entity?.let { ""","entityId":"$it"""" }.orEmpty()}}"""

    @Test
    fun `the names come from practice with the caller's token, and none is given without a token or on a refusal`() {
        val names = HttpClientNames(practice(), practice())
        names.names(client, entity, "t1") shouldBe mapOf("client" to "Acme Ltd", "entity" to "Acme Trade")
        auth.filterNotNull().toSet() shouldBe setOf("Bearer t1")
        names.names(client, null, null) shouldBe emptyMap()
        status = 404
        names.names(client, entity, "t1") shouldBe emptyMap()
    }

    @Test
    fun `a name answer not of the contract's shape leaves the name out`() {
        status = 200 + 1
        answer = """{"data":{"name":"Acme"}}"""
        HttpClientNames(practice(), practice()).names(client, entity, "t1") shouldBe emptyMap()
    }

    @Test
    fun `one client is a match with the machine token, several or none or an unreadable answer is no match`() {
        val other = UUID.randomUUID()
        answer = """{"matches":[${match(client, entity)}]}"""
        directory().match(firm, "a@example.test")?.let { listOf(it.clientId, it.contactId, it.entityId) } shouldBe
            listOf(client, contact, entity)
        auth.last() shouldBe "Bearer machine"
        bodies.last() shouldBe """{"firmId":"$firm","email":"a@example.test"}"""
        answer = """{"matches":[${match(client, null)},${match(client, entity)}]}"""
        directory().match(firm, "a@example.test")?.clientId shouldBe client
        answer = """{"matches":[${match(client, null)},${match(other, null)}]}"""
        directory().match(firm, "a@example.test") shouldBe null
        answer = """{"matches":[]}"""
        directory().match(firm, "a@example.test") shouldBe null
        answer = """{"matches":[{"clientId":"not-a-uuid","contactId":"$contact"}]}"""
        directory().match(firm, "a@example.test") shouldBe null
        status = 403
        directory().match(firm, "a@example.test") shouldBe null
    }
}
