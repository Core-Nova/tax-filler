package bg.taxfiller.filing

import bg.taxfiller.filing.model.DocumentValues
import bg.taxfiller.filing.model.TaxCase
import bg.taxfiller.filing.repository.CaseRepository
import bg.taxfiller.filing.repository.ItemRepository
import bg.taxfiller.jurisdictions.bg.testing.Synthetic
import bg.taxfiller.security.Scopes
import bg.taxfiller.security.TestTokens
import ch.qos.logback.classic.Logger
import ch.qos.logback.classic.spi.ILoggingEvent
import ch.qos.logback.classic.spi.ThrowableProxyUtil
import ch.qos.logback.core.read.ListAppender
import com.fasterxml.jackson.databind.JsonNode
import com.fasterxml.jackson.databind.ObjectMapper
import io.kotest.matchers.collections.shouldContainExactly
import io.kotest.matchers.shouldBe
import io.kotest.matchers.string.shouldContain
import io.kotest.matchers.string.shouldNotContain
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test
import org.slf4j.LoggerFactory
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.context.annotation.Import
import org.springframework.http.MediaType
import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.test.context.DynamicPropertyRegistry
import org.springframework.test.context.DynamicPropertySource
import org.springframework.test.web.servlet.MockMvc
import org.springframework.test.web.servlet.ResultActionsDsl
import org.springframework.test.web.servlet.get
import org.springframework.test.web.servlet.put
import java.util.UUID

/** Shared helpers for the tests that call the case API of the details, computation and missing endpoints. */
abstract class CaseApiTestBase {
    @Autowired lateinit var mvc: MockMvc

    @Autowired lateinit var tokens: TestTokens

    @Autowired lateinit var json: ObjectMapper

    @Autowired lateinit var jdbc: JdbcClient

    @Autowired lateinit var cases: CaseRepository

    @Autowired lateinit var items: ItemRepository

    @Autowired lateinit var engine: FakeEngine

    protected val person = Synthetic(21).person()

    @BeforeEach
    fun resetEngine() = engine.reset()

    protected fun user() = UUID.randomUUID().toString()

    protected fun bearer(userId: String) = "Bearer ${tokens.user(userId)}"

    protected fun delegated(
        client: String,
        vararg scopes: String,
    ) = "Bearer ${tokens.delegated(client, UUID.randomUUID().toString(), scopes.toSet(), setOf(2026))}"

    protected fun newCase(owner: String): TaxCase = cases.findOrCreate(UUID.fromString(owner), BG_2026)

    protected fun version(caseId: UUID): Int =
        jdbc
            .sql("select version from tax_case where id = ?")
            .param(caseId)
            .query(Int::class.java)
            .single()

    protected fun getJson(
        path: String,
        auth: String,
    ): ResultActionsDsl = mvc.get(path) { header("Authorization", auth) }

    protected fun putDetails(
        caseId: UUID,
        auth: String,
        body: String,
        ifMatch: Int? = null,
    ): ResultActionsDsl =
        mvc.put("/v1/cases/$caseId/details") {
            header("Authorization", auth)
            ifMatch?.let { header("If-Match", "\"$it\"") }
            contentType = MediaType.APPLICATION_JSON
            content = body
        }

    protected fun putAnswer(
        caseId: UUID,
        auth: String,
        key: String,
        value: String,
    ): ResultActionsDsl =
        mvc.put("/v1/cases/$caseId/answers/$key") {
            header("Authorization", auth)
            contentType = MediaType.APPLICATION_JSON
            content = """{"value":"$value"}"""
        }

    protected fun body(result: ResultActionsDsl): JsonNode = json.readTree(result.andReturn().response.getContentAsString(Charsets.UTF_8))

    /** A complete, valid set of details for [person]. */
    protected fun fullDetails(extra: String = ""): String =
        """
        {"firstName":"${person.firstName}","middleName":"${person.middleName}","lastName":"${person.familyName.filter { it.isLetter() }}",
         "egn":"${person.egn}","iban":"${person.iban}","address":"гр. Примерград, ул. Тестова 1",
         "phone":"+359 88 000 0000","email":"test@example.test"$extra}
        """.trimIndent()
}

@SpringBootTest(properties = ["taxfiller.filing.consumer-enabled=false"])
@AutoConfigureMockMvc
@Import(FilingTestBeans::class)
class TaxpayerDetailsTest : CaseApiTestBase() {
    companion object {
        @JvmStatic
        @DynamicPropertySource
        fun database(registry: DynamicPropertyRegistry) {
            registry.add("spring.datasource.url") { FilingTestDatabase.url }
            registry.add("spring.flyway.default-schema") { FilingTestDatabase.schema }
        }
    }

    @Test
    fun `details are stored, the personal number comes back masked and the owner can reveal it`() {
        val owner = user()
        val case = newCase(owner)
        putDetails(case.id, bearer(owner), fullDetails(""","details":{"children.count":2,"relief.home_repair":"150.5"}"""))
            .andExpect { status { isOk() } }
            .andExpect { header { string("Cache-Control", "no-store") } }

        val masked = body(getJson("/v1/cases/${case.id}/details", bearer(owner)))
        masked["stored"]["egn"].asText() shouldBe "******" + person.egn.takeLast(4)
        masked["stored"]["iban"].asText() shouldBe person.iban
        masked["stored"]["address"].asText() shouldBe "гр. Примерград, ул. Тестова 1"
        masked["stored"]["details"]["children.count"].asText() shouldBe "2"
        masked["stored"]["details"]["relief.home_repair"].asText() shouldBe "150.50"
        masked["suggested"].isNull shouldBe true

        val revealed = body(getJson("/v1/cases/${case.id}/details?reveal=egn", bearer(owner)))
        revealed["stored"]["egn"].asText() shouldBe person.egn
    }

    @Test
    fun `personal fields are sealed in the database and carry a key id`() {
        val owner = user()
        val case = newCase(owner)
        putDetails(case.id, bearer(owner), fullDetails()).andExpect { status { isOk() } }

        val row =
            jdbc
                .sql("select egn_enc, egn_kid, iban_enc, iban_kid, address_enc, address_kid from taxpayer_details where case_id = ?")
                .param(case.id)
                .query { rs, _ -> (1..6).map { rs.getString(it) } }
                .single()
        row[0] shouldNotContain person.egn
        row[2] shouldNotContain person.iban
        row[4] shouldNotContain "Примерград"
        row[1] shouldBe "dev-insecure-key"
        row[3] shouldBe "dev-insecure-key"
        row[5] shouldBe "dev-insecure-key"
    }

    @Test
    fun `a delegate with case read sees the details masked and cannot reveal the number`() {
        val owner = user()
        val case = newCase(owner)
        putDetails(case.id, bearer(owner), fullDetails()).andExpect { status { isOk() } }

        val auth = delegated(owner, Scopes.CASE_READ)
        body(getJson("/v1/cases/${case.id}/details", auth))["stored"]["egn"].asText() shouldBe "******" + person.egn.takeLast(4)
        getJson("/v1/cases/${case.id}/details?reveal=egn", auth).andExpect {
            status { isForbidden() }
            jsonPath("$.code") { value("owner_in_person_required") }
        }
    }

    @Test
    fun `another user gets 404 for every details call and a delegate without the scope 403`() {
        val owner = user()
        val case = newCase(owner)
        val stranger = bearer(user())
        getJson("/v1/cases/${case.id}/details", stranger).andExpect {
            status { isNotFound() }
            jsonPath("$.code") { value("case_not_found") }
        }
        putDetails(case.id, stranger, fullDetails()).andExpect { status { isNotFound() } }
        getJson("/v1/cases/${UUID.randomUUID()}/details", stranger).andExpect { status { isNotFound() } }
        // a delegate may read with case:read but not write
        putDetails(case.id, delegated(owner, Scopes.CASE_READ), fullDetails()).andExpect { status { isForbidden() } }
        getJson("/v1/cases/${case.id}/details", delegated(owner, Scopes.DOCUMENTS_READ)).andExpect { status { isForbidden() } }
        putDetails(case.id, delegated(owner, Scopes.CASE_WRITE), fullDetails()).andExpect { status { isOk() } }
    }

    @Test
    fun `invalid values are reported by field path with stable codes`() {
        val owner = user()
        val case = newCase(owner)
        // test-quality: synthetic the IBAN published as the standard German example, not an account
        val foreignIban = "DE89370400440532013000"
        val result =
            putDetails(
                case.id,
                bearer(owner),
                """
                {"firstName":"Ив4н","egn":"1234567890","iban":"$foreignIban","phone":"abc","email":"nope",
                 "details":{"children.count":21,"children.disabled_count":"x","relief.home_repair":"-5",
                            "advance.freelance":"1.234","unknown.key":"1","relief.donations.low":true}}
                """.trimIndent(),
            ).andExpect {
                status { isBadRequest() }
                content { contentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON) }
                jsonPath("$.code") { value("validation_failed") }
            }
        val errors = body(result)["errors"].associate { it["field"].asText() to it["code"].asText() }
        errors shouldBe
            mapOf(
                "firstName" to "invalid_name",
                "egn" to "invalid_egn",
                "iban" to "iban_not_bulgarian",
                "phone" to "invalid_phone",
                "email" to "invalid_email",
                "details.children.count" to "invalid_count",
                "details.children.disabled_count" to "invalid_count",
                "details.relief.home_repair" to "invalid_money",
                "details.advance.freelance" to "invalid_money",
                "details.unknown.key" to "unknown_detail",
                "details.relief.donations.low" to "invalid_money",
            )
        // nothing was stored and the version did not move
        version(case.id) shouldBe case.version
        body(getJson("/v1/cases/${case.id}/details", bearer(owner)))["stored"]["firstName"].isNull shouldBe true
    }

    @Test
    fun `checksums are checked for the personal number and the IBAN`() {
        val owner = user()
        val case = newCase(owner)
        val badEgn = person.egn.dropLast(1) + ((person.egn.last() - '0' + 1) % 10)
        val badIban = person.iban.dropLast(1) + ((person.iban.last() - '0' + 1) % 10)
        val errors =
            body(
                putDetails(case.id, bearer(owner), """{"egn":"$badEgn","iban":"$badIban"}""").andExpect { status { isBadRequest() } },
            )["errors"]
        errors.map { it["field"].asText() to it["code"].asText() } shouldContainExactly
            listOf("egn" to "invalid_egn", "iban" to "invalid_iban")
    }

    @Test
    fun `more disabled children than children is refused`() {
        val owner = user()
        val case = newCase(owner)
        val errors =
            body(
                putDetails(case.id, bearer(owner), """{"details":{"children.count":1,"children.disabled_count":2}}""")
                    .andExpect { status { isBadRequest() } },
            )["errors"]
        errors[0]["field"].asText() shouldBe "details.children.disabled_count"
        errors[0]["code"].asText() shouldBe "exceeds_children_count"
    }

    @Test
    fun `a save bumps the case version and a stale If-Match is 409 case_changed`() {
        val owner = user()
        val case = newCase(owner)
        val saved = body(putDetails(case.id, bearer(owner), fullDetails(), ifMatch = case.version).andExpect { status { isOk() } })
        saved["case"]["version"].asInt() shouldBe case.version + 1
        version(case.id) shouldBe case.version + 1

        putDetails(case.id, bearer(owner), fullDetails(), ifMatch = case.version).andExpect {
            status { isConflict() }
            jsonPath("$.code") { value("case_changed") }
        }
        version(case.id) shouldBe case.version + 1
        putDetails(case.id, bearer(owner), fullDetails(), ifMatch = case.version + 1).andExpect { status { isOk() } }
    }

    @Test
    fun `sending the masked number back keeps the stored one and blank values clear a field`() {
        val owner = user()
        val case = newCase(owner)
        putDetails(case.id, bearer(owner), fullDetails()).andExpect { status { isOk() } }
        val maskedNumber = "******" + person.egn.takeLast(4)

        putDetails(
            case.id,
            bearer(owner),
            """{"egn":"$maskedNumber","firstName":"  Тест  ","address":""}""",
        ).andExpect { status { isOk() } }
        val now = body(getJson("/v1/cases/${case.id}/details?reveal=egn", bearer(owner)))["stored"]
        now["egn"].asText() shouldBe person.egn
        now["firstName"].asText() shouldBe "Тест"
        now["address"].isNull shouldBe true
        now["iban"].isNull shouldBe true
    }

    @Test
    fun `empty details suggest values from confirmed documents without storing them`() {
        val owner = user()
        val case = newCase(owner)
        val document = UUID.randomUUID()
        items.replaceForDocument(
            case.id,
            DocumentValues(
                document,
                "sb_45_1",
                document.toString(),
                mapOf(
                    "employee_name" to "${person.firstName} ${person.middleName} ${person.familyName}",
                    "employee_egn" to person.egn,
                    "payout_iban" to person.iban,
                    "taxable_income" to "100.00",
                ),
            ),
            UUID.fromString(owner),
        )

        val suggested = body(getJson("/v1/cases/${case.id}/details", bearer(owner)))["suggested"]
        suggested["firstName"].asText() shouldBe person.firstName
        suggested["middleName"].asText() shouldBe person.middleName
        suggested["lastName"].asText() shouldBe person.familyName
        suggested["egn"].asText() shouldBe person.egn
        suggested["iban"].asText() shouldBe person.iban
        jdbc
            .sql("select count(*) from taxpayer_details where case_id = ?")
            .param(case.id)
            .query(Int::class.java)
            .single() shouldBe 0

        putDetails(case.id, bearer(owner), """{"firstName":"Тест"}""").andExpect { status { isOk() } }
        body(getJson("/v1/cases/${case.id}/details", bearer(owner)))["suggested"].isNull shouldBe true
    }

    @Test
    fun `no log line contains a personal number, an IBAN or an address`() {
        val owner = user()
        val case = newCase(owner)
        val appender = ListAppender<ILoggingEvent>().also { it.start() }
        val root = LoggerFactory.getLogger(Logger.ROOT_LOGGER_NAME) as Logger
        root.addAppender(appender)
        LoggerFactory.getLogger("capture-check").info("capture-check")
        try {
            putDetails(case.id, bearer(owner), fullDetails()).andExpect { status { isOk() } }
            getJson("/v1/cases/${case.id}/details?reveal=egn", bearer(owner)).andExpect { status { isOk() } }
            putDetails(
                case.id,
                bearer(owner),
                """{"egn":"${person.egn}9","iban":"${person.iban}0"}""",
            ).andExpect { status { isBadRequest() } }
            getJson("/v1/cases/${case.id}/computation", bearer(owner)).andExpect { status { isOk() } }
            getJson("/v1/cases/${case.id}/missing", bearer(owner)).andExpect { status { isOk() } }
        } finally {
            root.detachAppender(appender)
        }
        val text =
            appender.list.joinToString("\n") {
                it.formattedMessage + (it.throwableProxy?.let { t -> ThrowableProxyUtil.asString(t) } ?: "")
            }
        text shouldContain "capture-check"
        text shouldNotContain person.egn
        text shouldNotContain person.iban
        text shouldNotContain "Примерград"
    }
}

@SpringBootTest(properties = ["taxfiller.filing.consumer-enabled=false"])
@AutoConfigureMockMvc
@Import(FilingTestBeans::class)
class DetailsSuggestionMaskingTest : CaseApiTestBase() {
    companion object {
        @JvmStatic
        @DynamicPropertySource
        fun database(registry: DynamicPropertyRegistry) {
            registry.add("spring.datasource.url") { FilingTestDatabase.url }
            registry.add("spring.flyway.default-schema") { FilingTestDatabase.schema }
        }
    }

    private fun caseWithDocument(owner: String): TaxCase {
        val case = newCase(owner)
        val document = UUID.randomUUID()
        items.replaceForDocument(
            case.id,
            DocumentValues(
                document,
                "sb_45_1",
                document.toString(),
                mapOf(
                    "employee_egn" to person.egn,
                    "payout_iban" to person.iban,
                ),
            ),
            UUID.fromString(owner),
        )
        return case
    }

    @Test
    fun `a delegate sees the suggested personal number and IBAN masked`() {
        val owner = user()
        val case = caseWithDocument(owner)
        val suggested = body(getJson("/v1/cases/${case.id}/details", delegated(owner, Scopes.CASE_READ)))["suggested"]
        suggested["egn"].asText() shouldBe "*".repeat(person.egn.length - 4) + person.egn.takeLast(4)
        suggested["iban"].asText() shouldBe "*".repeat(person.iban.length - 4) + person.iban.takeLast(4)
    }

    @Test
    fun `the owner sees the suggestion in full`() {
        val owner = user()
        val case = caseWithDocument(owner)
        val suggested = body(getJson("/v1/cases/${case.id}/details", bearer(owner)))["suggested"]
        suggested["egn"].asText() shouldBe person.egn
        suggested["iban"].asText() shouldBe person.iban
    }
}
