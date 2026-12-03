package bg.taxfiller.filing

import bg.taxfiller.security.Scopes
import bg.taxfiller.validation.Egn
import bg.taxfiller.validation.Lnch
import bg.taxfiller.validation.Synthetic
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

/** The children of forms 2005 and 2006 in "Your details" (DX10): validation, counts, encryption, masking, the declarations read. */
@SpringBootTest(properties = ["taxfiller.filing.consumer-enabled=false"])
@AutoConfigureMockMvc
@Import(FilingTestBeans::class)
class ChildrenDetailsTest : CaseApiTestBase() {
    companion object {
        @JvmStatic
        @DynamicPropertySource
        fun database(registry: DynamicPropertyRegistry) {
            registry.add("spring.datasource.url") { FilingTestDatabase.url }
            registry.add("spring.flyway.default-schema") { FilingTestDatabase.schema }
        }
    }

    private val child = Synthetic(31).person()
    private val second = Synthetic(32).person()
    private val other = Synthetic(33).person()

    private fun letters(name: String) = name.filter { it.isLetter() }

    private fun childJson(
        p: Synthetic.Person,
        disabled: Boolean = false,
        extra: String = "",
    ): String {
        val parent = """{"firstName":"${other.firstName}","lastName":"${letters(other.familyName)}","personalId":"${other.egn}"}"""
        return """{"firstName":"${p.firstName}","lastName":"${letters(p.familyName)}","personalId":"${p.egn}",""" +
            """"residence":"BG","role":"parent","notInStateCare":true,"disabled":$disabled,"otherParent":$parent$extra}"""
    }

    /** A number valid as ЛНЧ and not as ЕГН, built from its weights (no real person). */
    private fun syntheticLnch(): String {
        val weights = intArrayOf(21, 19, 17, 13, 11, 9, 7, 3, 1)
        return (100_000_000 until 100_001_000)
            .map { n -> n.toString().let { it + (0 until 9).sumOf { i -> it[i].digitToInt() * weights[i] } % 10 } }
            .first { Lnch.isValid(it) && !Egn.isValid(it) }
    }

    private fun withChildren(vararg children: String) = fullDetails(""","taxResidence":"BG","children":[${children.joinToString(",")}]""")

    @Test
    fun `children are stored, the counts follow from them and the numbers come back masked`() {
        val owner = user()
        val case = newCase(owner)
        val decision = ""","disabilityDecision":{"number":"0042","date":"2024-02-01","validUntil":"2027-02-01"}"""
        putDetails(case.id, bearer(owner), withChildren(childJson(child), childJson(second, disabled = true, extra = decision)))
            .andExpect { status { isOk() } }

        val stored = body(getJson("/v1/cases/${case.id}/details", bearer(owner)))["stored"]
        stored["details"]["children.count"].asText() shouldBe "2"
        stored["details"]["children.disabled_count"].asText() shouldBe "1"
        stored["taxResidence"].asText() shouldBe "BG"
        stored["children"].size() shouldBe 2
        stored["children"][0]["personalId"].asText() shouldBe "******" + child.egn.takeLast(4)
        stored["children"][0]["otherParent"]["personalId"].asText() shouldBe "******" + other.egn.takeLast(4)
        stored["children"][1]["disabilityDecision"]["number"].asText() shouldBe "0042"

        val revealed = body(getJson("/v1/cases/${case.id}/details?reveal=egn", bearer(owner)))["stored"]
        revealed["children"][0]["personalId"].asText() shouldBe child.egn
    }

    @Test
    fun `the children are sealed in the database, nothing of them is in clear`() {
        val owner = user()
        val case = newCase(owner)
        putDetails(case.id, bearer(owner), withChildren(childJson(child))).andExpect { status { isOk() } }
        val row =
            jdbc
                .sql("select children_enc, children_kid, tax_residence from taxpayer_details where case_id = ?")
                .param(case.id)
                .query { rs, _ -> listOf(rs.getString(1), rs.getString(2), rs.getString(3)) }
                .single()
        row[0]!! shouldNotContain child.egn
        row[0]!! shouldNotContain child.firstName
        row[0]!! shouldNotContain other.egn
        row[1] shouldBe "dev-insecure-key"
        row[2] shouldBe "BG"
    }

    @Test
    fun `a count that disagrees with the children is refused`() {
        val owner = user()
        val case = newCase(owner)
        val body =
            fullDetails(""","details":{"children.count":3},"children":[${childJson(child)}]""")
        val errors = body(putDetails(case.id, bearer(owner), body).andExpect { status { isBadRequest() } })["errors"]
        errors.map { it["field"].asText() to it["code"].asText() } shouldBe listOf("details.children.count" to "children_count_mismatch")
    }

    @Test
    fun `every problem of a child is reported by path, never with its value`() {
        val owner = user()
        val case = newCase(owner)
        val bad =
            """
            {"taxResidence":"MARS","children":[
              {"firstName":"","lastName":"Т3ст","personalId":"1234567890","residence":"XX","role":"uncle","notInStateCare":false,
               "otherParent":{"middleName":"Иванов","personalId":"0000000001"}},
              {"firstName":"Ана","lastName":"Тест","personalId":"${child.egn}","residence":"BG","role":"guardian",
               "disabilityDecision":{"date":"2024-13-01"}}]}
            """.trimIndent()
        val result = putDetails(case.id, bearer(owner), bad).andExpect { status { isBadRequest() } }
        val errors = body(result)["errors"].associate { it["field"].asText() to it["code"].asText() }
        errors shouldBe
            mapOf(
                "taxResidence" to "invalid_residence",
                "children[0].firstName" to "required",
                "children[0].lastName" to "invalid_name",
                "children[0].personalId" to "invalid_egn",
                "children[0].residence" to "invalid_residence",
                "children[0].role" to "invalid_role",
                "children[0].notInStateCare" to "child_in_state_care",
                "children[0].otherParent.personalId" to "invalid_egn",
                "children[0].otherParent.firstName" to "required",
                "children[0].otherParent.lastName" to "required",
                "children[1].notInStateCare" to "required",
                "children[1].disabilityDecision.date" to "invalid_date",
            )
        result.andReturn().response.getContentAsString(Charsets.UTF_8) shouldNotContain child.egn
    }

    @Test
    fun `a child with an LNCH needs a birth date`() {
        val owner = user()
        val case = newCase(owner)
        val lnch = syntheticLnch()
        val noDate = childJson(child).replace(child.egn, lnch)
        val errors = body(putDetails(case.id, bearer(owner), withChildren(noDate)).andExpect { status { isBadRequest() } })["errors"]
        errors.map { it["field"].asText() to it["code"].asText() } shouldBe listOf("children[0].birthDate" to "required")
        val withDate = noDate.replace("\"residence\"", "\"birthDate\":\"2020-05-05\",\"residence\"")
        putDetails(case.id, bearer(owner), withChildren(withDate)).andExpect { status { isOk() } }
    }

    @Test
    fun `sending the masked numbers of a child back keeps the stored ones`() {
        val owner = user()
        val case = newCase(owner)
        putDetails(case.id, bearer(owner), withChildren(childJson(child))).andExpect { status { isOk() } }
        val shown = body(getJson("/v1/cases/${case.id}/details", bearer(owner)))["stored"]
        val echoed = json.writeValueAsString(shown["children"])
        putDetails(case.id, bearer(owner), fullDetails(""","children":$echoed""")).andExpect { status { isOk() } }
        val now = body(getJson("/v1/cases/${case.id}/details?reveal=egn", bearer(owner)))["stored"]["children"][0]
        now["personalId"].asText() shouldBe child.egn
        now["otherParent"]["personalId"].asText() shouldBe other.egn
    }

    @Test
    fun `leaving the children out clears them and the counts stay as sent`() {
        val owner = user()
        val case = newCase(owner)
        putDetails(case.id, bearer(owner), withChildren(childJson(child))).andExpect { status { isOk() } }
        putDetails(case.id, bearer(owner), fullDetails(""","details":{"children.count":1}""")).andExpect { status { isOk() } }
        val stored = body(getJson("/v1/cases/${case.id}/details", bearer(owner)))["stored"]
        stored["children"].size() shouldBe 0
        stored["details"]["children.count"].asText() shouldBe "1"
    }

    @Test
    fun `the declarations read gives the owner whole numbers and a delegate masked ones`() {
        val owner = user()
        val case = newCase(owner)
        putDetails(case.id, bearer(owner), withChildren(childJson(child, disabled = true))).andExpect { status { isOk() } }

        val own =
            getJson("/v1/cases/${case.id}/details/children", bearer(owner)).andExpect {
                status { isOk() }
                header { string("Cache-Control", "no-store") }
            }
        val mine = body(own)
        mine["whole"].asBoolean() shouldBe true
        mine["caseVersion"].asInt() shouldBe version(case.id)
        mine["declarant"]["personalId"].asText() shouldBe person.egn
        mine["declarant"]["personalIdKind"].asText() shouldBe "EGN"
        mine["taxResidence"].asText() shouldBe "BG"
        mine["children"][0]["person"]["personalId"].asText() shouldBe child.egn
        mine["children"][0]["disabled"].asBoolean() shouldBe true
        mine["children"][0]["otherParent"]["personalId"].asText() shouldBe other.egn

        val theirs = body(getJson("/v1/cases/${case.id}/details/children", delegated(owner, Scopes.CASE_READ)))
        theirs["whole"].asBoolean() shouldBe false
        theirs["children"][0]["person"]["personalId"].asText() shouldBe "******" + child.egn.takeLast(4)
        theirs["children"][0]["person"]["personalIdKind"].asText() shouldBe "EGN"

        getJson("/v1/cases/${case.id}/details/children", bearer(user())).andExpect { status { isNotFound() } }
        // a delegate without case:read is refused with the decision reason (PV06)
        getJson("/v1/cases/${case.id}/details/children", delegated(owner, Scopes.DOCUMENTS_READ)).andExpect { status { isForbidden() } }
    }

    @Test
    fun `the data export carries the children in clear for the owner`() {
        val owner = user()
        val case = newCase(owner)
        putDetails(case.id, bearer(owner), withChildren(childJson(child))).andExpect { status { isOk() } }
        val export = body(getJson("/v1/users/me/export", bearer(owner)))
        val details = export["cases"].single { it["id"].asText() == case.id.toString() }["details"]
        details["children"][0]["personalId"].asText() shouldBe child.egn
        details["taxResidence"].asText() shouldBe "BG"
    }

    @Test
    fun `no log line contains a child's name or personal number`() {
        val owner = user()
        val case = newCase(owner)
        val appender = ListAppender<ILoggingEvent>().also { it.start() }
        val root = LoggerFactory.getLogger(Logger.ROOT_LOGGER_NAME) as Logger
        root.addAppender(appender)
        LoggerFactory.getLogger("capture-check").info("capture-check")
        try {
            putDetails(case.id, bearer(owner), withChildren(childJson(child))).andExpect { status { isOk() } }
            getJson("/v1/cases/${case.id}/details/children", bearer(owner)).andExpect { status { isOk() } }
            getJson("/v1/cases/${case.id}/details/children", delegated(owner, Scopes.CASE_READ)).andExpect { status { isOk() } }
            putDetails(case.id, bearer(owner), withChildren(childJson(child).replace(child.egn, child.egn.dropLast(1) + "0")))
        } finally {
            root.detachAppender(appender)
        }
        val text = appender.list.joinToString("\n") { it.formattedMessage }
        text shouldContain "capture-check"
        text shouldNotContain child.egn
        text shouldNotContain other.egn
        text shouldNotContain child.firstName
    }
}
