package bg.taxfiller.practice

import bg.taxfiller.security.TestTokens
import com.fasterxml.jackson.databind.JsonNode
import com.fasterxml.jackson.databind.ObjectMapper
import io.kotest.matchers.shouldBe
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.context.annotation.Import
import org.springframework.http.MediaType
import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.mock.web.MockHttpServletResponse
import org.springframework.test.context.DynamicPropertyRegistry
import org.springframework.test.context.DynamicPropertySource
import org.springframework.test.web.servlet.MockMvc
import org.springframework.test.web.servlet.delete
import org.springframework.test.web.servlet.get
import org.springframework.test.web.servlet.patch
import org.springframework.test.web.servlet.post
import org.springframework.transaction.support.TransactionTemplate
import java.util.UUID

/** A firm member as the tests use them: their account id and a token for [roles] in [firm]. */
data class Member(
    val sub: String,
    val firm: String,
    val token: String,
)

/** A response read once: status, body as JSON (or null) and the ETag. */
data class Answer(
    val status: Int,
    val body: JsonNode?,
    val etag: String?,
) {
    val id: String get() = body!!["id"].asText()
    val version: Int get() = body!!["version"].asInt()
    val code: String? get() = body?.get("code")?.asText()

    fun ifMatch(): String = "\"$version\""
}

/**
 * Shared set-up of the practice-service tests: one application (consumers and relay off, `firm.practice` on), firm
 * members with tokens from [TestTokens], and short helpers for the record calls. Synthetic data only: made-up names,
 * random UUIDs.
 */
@SpringBootTest(properties = [CONSUMERS_OFF, RELAY_OFF, PRACTICE_ON])
@AutoConfigureMockMvc
@Import(TestBeans::class)
abstract class PracticeTestBase {
    companion object {
        @JvmStatic
        @DynamicPropertySource
        fun database(registry: DynamicPropertyRegistry) = databaseProperties(registry)
    }

    @Autowired lateinit var mvc: MockMvc

    @Autowired lateinit var tokens: TestTokens

    @Autowired lateinit var json: ObjectMapper

    @Autowired lateinit var jdbc: JdbcClient

    @Autowired lateinit var tx: TransactionTemplate

    protected fun newFirm(): String = someone()

    protected fun member(
        firm: String,
        vararg roles: String,
    ): Member {
        val sub = someone()
        return Member(sub, firm, tokens.member(sub, firm, roles.toList()))
    }

    protected fun partner(firm: String) = member(firm, "partner")

    protected fun accountant(firm: String) = member(firm, "accountant")

    protected fun read(response: MockHttpServletResponse): Answer {
        val text = response.contentAsString
        return Answer(response.status, if (text.isBlank()) null else json.readTree(text), response.getHeader("ETag"))
    }

    protected fun create(
        path: String,
        who: Member,
        body: Any,
        key: String = someone(),
    ): Answer =
        read(
            mvc
                .post("/v1/$path") {
                    header("Authorization", "Bearer ${who.token}")
                    header("Idempotency-Key", key)
                    contentType = MediaType.APPLICATION_JSON
                    content = json.writeValueAsString(body)
                }.andReturn()
                .response,
        )

    protected fun get(
        path: String,
        who: Member,
    ): Answer = read(mvc.get("/v1/$path") { header("Authorization", "Bearer ${who.token}") }.andReturn().response)

    protected fun patch(
        path: String,
        who: Member,
        ifMatch: String?,
        body: Any,
    ): Answer =
        read(
            mvc
                .patch("/v1/$path") {
                    header("Authorization", "Bearer ${who.token}")
                    if (ifMatch != null) header("If-Match", ifMatch)
                    contentType = MediaType.parseMediaType("application/merge-patch+json")
                    content = json.writeValueAsString(body)
                }.andReturn()
                .response,
        )

    protected fun move(
        path: String,
        who: Member,
        ifMatch: String?,
        to: String,
        input: Map<String, Any?> = emptyMap(),
    ): Answer =
        read(
            mvc
                .post("/v1/$path/transitions") {
                    header("Authorization", "Bearer ${who.token}")
                    if (ifMatch != null) header("If-Match", ifMatch)
                    contentType = MediaType.APPLICATION_JSON
                    content = json.writeValueAsString(mapOf("to" to to, "input" to input))
                }.andReturn()
                .response,
        )

    protected fun delete(
        path: String,
        who: Member,
        ifMatch: String?,
    ): Answer =
        read(
            mvc
                .delete("/v1/$path") {
                    header("Authorization", "Bearer ${who.token}")
                    if (ifMatch != null) header("If-Match", ifMatch)
                }.andReturn()
                .response,
        )

    protected fun newClient(
        who: Member,
        name: String = "Example Family",
    ): Answer = create("clients", who, mapOf("name" to name, "kind" to "family")).also { it.status shouldBe 201 }

    /**
     * Puts a prospect straight into `client`, as the signed proposal and approved AML file will (later slices): there
     * is no manual move for it.
     */
    protected fun makeActiveClient(
        firm: String,
        clientId: String,
    ) {
        inFirm(firm) {
            jdbc
                .sql(
                    "update client_group set status = 'client', version = version + 1 where id = ?",
                ).param(UUID.fromString(clientId))
                .update()
        }
    }

    protected fun <T> inFirm(
        firm: String?,
        work: () -> T,
    ): T {
        @Suppress("UNCHECKED_CAST")
        return tx.execute {
            if (firm != null) {
                jdbc
                    .sql("select set_config('app.firm_id', ?, true)")
                    .param(firm)
                    .query(String::class.java)
                    .single()
            }
            work()
        } as T
    }

    /** Outbox rows of [subject] whose payload names [clientId], oldest first. */
    protected fun outboxEvents(
        subject: String,
        clientId: String,
    ): List<JsonNode> =
        jdbc
            .sql("select payload::text from outbox_event where subject = ? and payload ->> 'clientId' = ? order by created_at, id")
            .params(subject, clientId)
            .query(String::class.java)
            .list()
            .map { json.readTree(it) }
}
