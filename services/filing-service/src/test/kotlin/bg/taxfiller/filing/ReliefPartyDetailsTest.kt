package bg.taxfiller.filing

import bg.taxfiller.jurisdictions.bg.testing.Synthetic
import bg.taxfiller.security.Scopes
import ch.qos.logback.classic.Logger
import ch.qos.logback.classic.spi.ILoggingEvent
import ch.qos.logback.core.read.ListAppender
import io.kotest.matchers.shouldBe
import io.kotest.matchers.string.shouldContain
import io.kotest.matchers.string.shouldNotContain
import org.junit.jupiter.api.Test
import org.slf4j.LoggerFactory
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.context.annotation.Import
import org.springframework.test.context.DynamicPropertyRegistry
import org.springframework.test.context.DynamicPropertySource

/**
 * The personal data of Appendix 10 in "Your details" (DX12b): the spouse of the young-family relief (Part V т. 3, т. 6) and
 * the address of the repaired home (Part VIII т. 3). Validation, encryption at rest, masking, the export, no logs, and
 * nothing of them sent to the engine.
 */
@SpringBootTest(properties = ["taxfiller.filing.consumer-enabled=false"])
@AutoConfigureMockMvc
@Import(FilingTestBeans::class)
class ReliefPartyDetailsTest : CaseApiTestBase() {
    companion object {
        @JvmStatic
        @DynamicPropertySource
        fun database(registry: DynamicPropertyRegistry) {
            registry.add("spring.datasource.url") { FilingTestDatabase.url }
            registry.add("spring.flyway.default-schema") { FilingTestDatabase.schema }
        }
    }

    private val spouse = Synthetic(41).person()
    private val street = "ул. Тестова 7, ап. 3"

    private fun spouseJson(extra: String = "") =
        """{"firstName":"${spouse.firstName}","middleName":"${spouse.middleName}",""" +
            """"lastName":"${spouse.familyName.filter { it.isLetter() }}","personalId":"${spouse.egn}","loanSignedBy":"both"$extra}"""

    private val homeJson =
        """{"region":"Примерна","municipality":"Примерна","settlement":"гр. Примерград","postcode":"1000","street":"$street"}"""

    private fun withBoth() = fullDetails(""","spouse":${spouseJson()},"repairedHome":$homeJson""")

    @Test
    fun `the spouse and the repaired home are stored and the spouse's number comes back masked`() {
        val owner = user()
        val case = newCase(owner)
        putDetails(case.id, bearer(owner), withBoth()).andExpect { status { isOk() } }

        val stored = body(getJson("/v1/cases/${case.id}/details", bearer(owner)))["stored"]
        stored["spouse"]["firstName"].asText() shouldBe spouse.firstName
        stored["spouse"]["personalId"].asText() shouldBe "******" + spouse.egn.takeLast(4)
        stored["spouse"]["loanSignedBy"].asText() shouldBe "both"
        stored["repairedHome"]["postcode"].asText() shouldBe "1000"
        stored["repairedHome"]["street"].asText() shouldBe street

        val revealed = body(getJson("/v1/cases/${case.id}/details?reveal=egn", bearer(owner)))["stored"]
        revealed["spouse"]["personalId"].asText() shouldBe spouse.egn

        val delegate = body(getJson("/v1/cases/${case.id}/details", delegated(owner, Scopes.CASE_READ)))["stored"]
        delegate["spouse"]["personalId"].asText() shouldBe "******" + spouse.egn.takeLast(4)
    }

    @Test
    fun `both are sealed in the database, nothing of them is in clear`() {
        val owner = user()
        val case = newCase(owner)
        putDetails(case.id, bearer(owner), withBoth()).andExpect { status { isOk() } }
        val sql =
            "select spouse_enc, spouse_kid, repaired_home_enc, repaired_home_kid, details::text " +
                "from taxpayer_details where case_id = ?"
        val row =
            jdbc
                .sql(sql)
                .param(case.id)
                .query { rs, _ -> (1..5).map { rs.getString(it) } }
                .single()
        row[0]!! shouldNotContain spouse.egn
        row[0]!! shouldNotContain spouse.firstName
        row[1] shouldBe "dev-insecure-key"
        row[2]!! shouldNotContain "Примерград"
        row[3] shouldBe "dev-insecure-key"
        row[4]!! shouldNotContain spouse.egn
    }

    @Test
    fun `every problem is reported by path, never with its value`() {
        val owner = user()
        val case = newCase(owner)
        val bad =
            """
            {"spouse":{"firstName":"","lastName":"Т3ст","personalId":"1234567890","loanSignedBy":"bank"},
             "repairedHome":{"settlement":"","postcode":"10000","street":""}}
            """.trimIndent()
        val result = putDetails(case.id, bearer(owner), bad).andExpect { status { isBadRequest() } }
        val errors = body(result)["errors"].associate { it["field"].asText() to it["code"].asText() }
        errors shouldBe
            mapOf(
                "spouse.firstName" to "required",
                "spouse.lastName" to "invalid_name",
                "spouse.personalId" to "invalid_egn",
                "spouse.loanSignedBy" to "invalid_choice",
                "repairedHome.settlement" to "required",
                "repairedHome.postcode" to "invalid_postcode",
                "repairedHome.street" to "required",
            )
        result.andReturn().response.getContentAsString(Charsets.UTF_8) shouldNotContain "1234567890"
    }

    @Test
    fun `an empty object counts as not given`() {
        val owner = user()
        val case = newCase(owner)
        putDetails(case.id, bearer(owner), fullDetails(""","spouse":{},"repairedHome":{}""")).andExpect { status { isOk() } }
        val stored = body(getJson("/v1/cases/${case.id}/details", bearer(owner)))["stored"]
        stored["spouse"].isNull shouldBe true
        stored["repairedHome"].isNull shouldBe true
    }

    @Test
    fun `sending the spouse's masked number back keeps the stored one, leaving the objects out clears them`() {
        val owner = user()
        val case = newCase(owner)
        putDetails(case.id, bearer(owner), withBoth()).andExpect { status { isOk() } }
        val shown = body(getJson("/v1/cases/${case.id}/details", bearer(owner)))["stored"]
        val echoed = json.writeValueAsString(shown["spouse"])
        putDetails(case.id, bearer(owner), fullDetails(""","spouse":$echoed""")).andExpect { status { isOk() } }
        val now = body(getJson("/v1/cases/${case.id}/details?reveal=egn", bearer(owner)))["stored"]
        now["spouse"]["personalId"].asText() shouldBe spouse.egn
        now["repairedHome"].isNull shouldBe true

        putDetails(case.id, bearer(owner), fullDetails("")).andExpect { status { isOk() } }
        body(getJson("/v1/cases/${case.id}/details", bearer(owner)))["stored"]["spouse"].isNull shouldBe true
    }

    @Test
    fun `the engine never receives the spouse or the address`() {
        val owner = user()
        val case = newCase(owner)
        putDetails(case.id, bearer(owner), withBoth()).andExpect { status { isOk() } }
        getJson("/v1/cases/${case.id}/computation", bearer(owner)).andExpect { status { isOk() } }
        val sent = json.writeValueAsString(engine.lastInput!!)
        sent shouldNotContain spouse.egn
        sent shouldNotContain spouse.firstName
        sent shouldNotContain "Примерград"
    }

    @Test
    fun `the data export carries the spouse and the address in clear for the owner`() {
        val owner = user()
        val case = newCase(owner)
        putDetails(case.id, bearer(owner), withBoth()).andExpect { status { isOk() } }
        val export = body(getJson("/v1/users/me/export", bearer(owner)))
        val details = export["cases"].single { it["id"].asText() == case.id.toString() }["details"]
        details["spouse"]["personalId"].asText() shouldBe spouse.egn
        details["repairedHome"]["settlement"].asText() shouldBe "гр. Примерград"
    }

    @Test
    fun `no log line contains the spouse's name or number or the address`() {
        val owner = user()
        val case = newCase(owner)
        val appender = ListAppender<ILoggingEvent>().also { it.start() }
        val root = LoggerFactory.getLogger(Logger.ROOT_LOGGER_NAME) as Logger
        root.addAppender(appender)
        LoggerFactory.getLogger("capture-check").info("capture-check")
        try {
            putDetails(case.id, bearer(owner), withBoth()).andExpect { status { isOk() } }
            getJson("/v1/cases/${case.id}/details", delegated(owner, Scopes.CASE_READ)).andExpect { status { isOk() } }
            val wrongNumber = spouseJson().replace(spouse.egn, spouse.egn.dropLast(1) + "0")
            putDetails(case.id, bearer(owner), fullDetails(""","spouse":$wrongNumber"""))
        } finally {
            root.detachAppender(appender)
        }
        val text = appender.list.joinToString("\n") { it.formattedMessage }
        text shouldContain "capture-check"
        text shouldNotContain spouse.egn
        text shouldNotContain spouse.firstName
        text shouldNotContain street
    }
}
