package bg.taxfiller.engine.vat

import bg.taxfiller.engine.EngineTokenConfig
import bg.taxfiller.engine.model.VatReturnInput
import bg.taxfiller.security.TestTokens
import com.fasterxml.jackson.databind.JsonNode
import com.fasterxml.jackson.databind.ObjectMapper
import io.kotest.matchers.collections.shouldBeEmpty
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.context.annotation.Import
import org.springframework.http.MediaType
import org.springframework.test.web.servlet.MockMvc
import org.springframework.test.web.servlet.ResultActionsDsl
import org.springframework.test.web.servlet.get
import org.springframework.test.web.servlet.post
import java.security.MessageDigest
import java.util.Base64
import java.util.HexFormat

/** TX10: the five VAT endpoints over HTTP, their shapes against the contract and their refusals. */
@SpringBootTest
@AutoConfigureMockMvc
@Import(EngineTokenConfig::class)
class VatApiTest {
    @Autowired lateinit var mvc: MockMvc

    @Autowired lateinit var tokens: TestTokens

    @Autowired lateinit var json: ObjectMapper

    private val month =
        VatFixtures.month(
            listOf(VatFixtures.sale(), VatFixtures.sale(2, "20" to "70.00").copy(partnerId = "DE000000001")),
            listOf(VatFixtures.purchase()),
        )

    private fun post(
        path: String,
        body: Any,
    ): ResultActionsDsl =
        mvc.post("/v1/BG/2026/vat/$path") {
            header("Authorization", "Bearer ${tokens.user("user-1")}")
            contentType = MediaType.APPLICATION_JSON
            content = body as? String ?: json.writeValueAsString(body)
        }

    private fun get(path: String) = mvc.get(path) { header("Authorization", "Bearer ${tokens.user("user-1")}") }

    private fun ResultActionsDsl.body(): JsonNode {
        andExpect { status { isOk() } }
        return json.readTree(andReturn().response.contentAsByteArray)
    }

    private fun ResultActionsDsl.refused(
        status: Int,
        code: String,
    ): JsonNode {
        andExpect {
            status { isEqualTo(status) }
            jsonPath("$.code") { value(code) }
        }
        return json.readTree(andReturn().response.contentAsByteArray)
    }

    @Test
    fun `the layout names everything a screen draws`() {
        val body = get("/v1/BG/2026/vat/layout").body()
        ContractShape.problems("VatLayout", body).shouldBeEmpty()
        body.path("lastPeriod").textValue() shouldBe "2028-06"
        body.path("cells").size() shouldBe VatFixtures.pack.returnDef.cells.size
    }

    @Test
    fun `a month is computed with its explanations`() {
        val body = post("returns/compute", month).body()
        ContractShape.problems("VatReturn", body).shouldBeEmpty()
        body.path("result").path("payable").textValue() shouldBe "10.00"
        body
            .path("vies")
            .path("rows")
            .single()
            .path("goods")
            .textValue() shouldBe "70.00"
        body.path("blocked").booleanValue() shouldBe false
        val total = body.path("cells").first { it.path("cell").textValue() == "50" }
        total.path("parts").map { it.path("cell").textValue() to it.path("sign").intValue() } shouldBe listOf("20" to 1, "40" to -1)
    }

    @Test
    fun `a month with a blocking finding is still computed, but gives no files`() {
        val blocked = month.copy(sales = listOf(VatFixtures.sale().copy(partnerName = null)))
        val computed = post("returns/compute", blocked).body()
        ContractShape.problems("VatReturn", computed).shouldBeEmpty()
        computed.path("blocked").booleanValue() shouldBe true
        val problem = post("returns/files", blocked).refused(422, "vat_return_blocked")
        problem.path("findings").map { it.path("code").textValue() } shouldBe listOf("row.name_with_id")
        ContractShape.problems("VatFinding", problem.path("findings").first()).shouldBeEmpty()
    }

    @Test
    fun `the files carry their size and checksum and are read back`() {
        val body = post("returns/files", month).body()
        ContractShape.problems("VatFiles", body).shouldBeEmpty()
        body.path("files").map { it.path("name").textValue() } shouldBe listOf("DEKLAR.TXT", "PRODAGBI.TXT", "POKUPKI.TXT", "VIES.TXT")
        body.path("files").forEach { file ->
            val bytes = Base64.getDecoder().decode(file.path("contentBase64").textValue())
            file.path("sizeBytes").intValue() shouldBe bytes.size
            file.path("sha256").textValue() shouldBe HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(bytes))
        }
        val files =
            body.path("files").map {
                mapOf(
                    "name" to it.path("name").textValue(),
                    "contentBase64" to it.path("contentBase64").textValue(),
                )
            }
        val read = post("files/read", mapOf("files" to files)).body()
        ContractShape.problems("VatReadResult", read).shouldBeEmpty()
        read.path("currency").textValue() shouldBe "EUR"
        read.path("sales").size() shouldBe 2
        read.path("findings").size() shouldBe 0
        val again =
            json.convertValue(
                mapOf(
                    "period" to "2026-03",
                    "registrant" to month.registrant,
                    "sales" to read.path("sales"),
                    "purchases" to read.path("purchases"),
                ),
                VatReturnInput::class.java,
            )
        post("returns/files", again).body().path("files") shouldBe body.path("files")
    }

    @Test
    fun `a document gives a proposal`() {
        val body =
            post(
                "postings/propose",
                """{"kind":"INVOICE","side":"BUYER","documentNumber":"77","documentDate":"2026-03-05","supply":"SERVICES",
                    "partner":{"country":"IE","vatNumber":"IE0000001A","name":"Example Ltd"},"lines":[{"base":"100.00"}]}""",
            ).body()
        ContractShape.problems("VatPostingProposal", body).shouldBeEmpty()
        body.path("protocolRequired").booleanValue() shouldBe true
        body.path("personReasons").map { it.path("key").textValue() } shouldBe listOf("credit_decision", "protocol_needed")
    }

    @Test
    fun `a wrong period, file or amount is refused and never repeated`() {
        post("returns/compute", month.copy(period = "2026-13")).refused(400, "vat_period_invalid")
        post("returns/compute", month.copy(period = "2025-12")).refused(400, "vat_period_outside_year")
        post("files/read", """{"files":[{"name":"OTHER.TXT","contentBase64":""}]}""").refused(400, "vat_file_unknown")
        post("files/read", """{"files":[]}""").refused(400, "vat_file_unknown")
        post("files/read", """{"files":[{"name":"POKUPKI.TXT","contentBase64":"***"}]}""").refused(400, "vat_file_unreadable")
        listOf("100.005", "1e5", "1,00").forEach { amount ->
            val body = json.writeValueAsString(month).replaceFirst("\"100.00\"", "\"$amount\"")
            post(
                "returns/compute",
                body,
            ).andExpect { status { isBadRequest() } }.andReturn().response.contentAsString.contains(amount) shouldBe
                false
        }
    }

    @Test
    fun `a pack without VAT rules has none`() {
        get("/v1/BG/2025/vat/layout").refused(404, "vat_not_defined")
        mvc.get("/v1/BG/2026/vat/layout").andExpect { status { isUnauthorized() } }
    }
}
