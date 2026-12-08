package bg.taxfiller.practice

import bg.taxfiller.practice.client.SimpleSignatureProvider
import bg.taxfiller.security.TestTokens
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.context.annotation.Import
import org.springframework.http.MediaType
import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.test.context.DynamicPropertyRegistry
import org.springframework.test.context.DynamicPropertySource
import org.springframework.test.web.servlet.MockMvc
import org.springframework.test.web.servlet.get
import org.springframework.test.web.servlet.post
import org.springframework.transaction.support.TransactionTemplate
import java.util.HexFormat
import java.util.UUID

/** `firm.practice` at its registry default (off): every `/v1` route answers 404, health and `/version` still answer. */
@SpringBootTest(properties = [CONSUMERS_OFF, RELAY_OFF, ESIGN_ON])
@AutoConfigureMockMvc
@Import(TestBeans::class)
class FlagOffTest {
    companion object {
        @JvmStatic
        @DynamicPropertySource
        fun database(registry: DynamicPropertyRegistry) = databaseProperties(registry)
    }

    @Autowired lateinit var mvc: MockMvc

    @Autowired lateinit var tokens: TestTokens

    @Autowired lateinit var jdbc: JdbcClient

    @Autowired lateinit var tx: TransactionTemplate

    @Test
    fun `with the flag off the service has no records`() {
        val firm = someone()
        val partner = tokens.member(someone(), firm, listOf("partner"))
        mvc.get("/v1/clients") { header("Authorization", "Bearer $partner") }.andExpect {
            status { isNotFound() }
            jsonPath("$.code") { value("not_found") }
        }
        mvc.post("/v1/clients") { header("Authorization", "Bearer $partner") }.andExpect { status { isNotFound() } }
        mvc.get("/v1/entities/${someone()}") { header("Authorization", "Bearer $partner") }.andExpect { status { isNotFound() } }
        listOf("poas", "keps", "intake-forms", "portal-access").forEach { path ->
            mvc.get("/v1/$path") { header("Authorization", "Bearer $partner") }.andExpect { status { isNotFound() } }
        }
        mvc.get("/version").andExpect { status { isOk() } }
        mvc.get("/actuator/health/liveness").andExpect { status { isOk() } }
    }

    @Test
    fun `with the flag off a correctly signed provider callback finds no proposal either`() {
        val firm = UUID.randomUUID()
        val proposal = UUID.randomUUID()
        tx.execute {
            jdbc
                .sql("select set_config('app.firm_id', ?, true)")
                .param(firm.toString())
                .query(String::class.java)
                .single()
            jdbc
                .sql(
                    "insert into client_group (id, firm_id, client_id, version, status, data, created_at, updated_at) " +
                        "values (?, ?, ?, 1, 'prospect', '{}', now(), now())",
                ).params(proposal, firm, proposal)
                .update()
            jdbc
                .sql(
                    "insert into proposal (id, firm_id, client_id, version, status, data, created_at, updated_at) " +
                        "values (?, ?, ?, 1, 'sent', '{}', now(), now())",
                ).params(proposal, firm, proposal)
                .update()
            jdbc
                .sql(
                    "insert into signature_request (id, firm_id, proposal_id, provider, reference, created_at) values (?, ?, ?, 'simple', 'r', now())",
                ).params(UUID.randomUUID(), firm, proposal)
                .update()
        }
        val body = """{"eventId":"e-1","outcome":"signed"}""".toByteArray()
        mvc
            .post("/v1/proposals/$proposal/sign-callback") {
                header("X-Signature", HexFormat.of().formatHex(SimpleSignatureProvider.sign(ESIGN_KEY, body)))
                contentType = MediaType.APPLICATION_JSON
                content = body
            }.andExpect { status { isNotFound() } }
    }
}
