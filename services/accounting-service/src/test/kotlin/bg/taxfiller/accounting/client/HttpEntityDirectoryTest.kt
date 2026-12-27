package bg.taxfiller.accounting.client

import bg.taxfiller.accounting.model.PracticeUnavailableException
import bg.taxfiller.contracts.practice.PracticeRestClient
import io.kotest.assertions.throwables.shouldThrow
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.AfterEach
import org.junit.jupiter.api.Test
import org.springframework.web.client.RestClient
import java.util.UUID

/** An entity over HTTP: the caller's token forwarded, a hidden entity is none, an outage is said to be one. */
class HttpEntityDirectoryTest {
    private val server = StubServer()

    @AfterEach
    fun stop() = server.stop()

    private fun directory(
        token: String? = "token-1",
        port: Int = server.port,
    ) = HttpEntityDirectory(PracticeRestClient(RestClient.builder().baseUrl("http://127.0.0.1:$port").build())) { token }

    @Test
    fun `the client group, name and register number come from practice-service`() {
        val id = UUID.randomUUID()
        val client = UUID.randomUUID()
        server.answer = 200 to
            """{"id":"$id","type":"entity","version":3,"firmId":"${UUID.randomUUID()}","status":{"key":"active","tone":"success"},
            "actions":[],"lock":null,"data":{"clientId":"$client","name":"Примерна фирма","entityKind":"ood","registerId":"000000000"}}"""
        val facts = directory().find(id)!!
        facts.clientId shouldBe client
        facts.registerId shouldBe "000000000"
        server.path shouldBe "/v1/entities/$id"
        server.authorization shouldBe "Bearer token-1"
    }

    @Test
    fun `403 and 404 are no entity, everything else is an outage`() {
        listOf(403, 404).forEach {
            server.answer = it to "{}"
            directory().find(UUID.randomUUID()) shouldBe null
        }
        listOf(401, 500).forEach {
            server.answer = it to "{}"
            shouldThrow<PracticeUnavailableException> { directory().find(UUID.randomUUID()) }
        }
        shouldThrow<PracticeUnavailableException> { directory(port = 1).find(UUID.randomUUID()) }
        shouldThrow<PracticeUnavailableException> { directory(token = null).find(UUID.randomUUID()) }
    }
}
