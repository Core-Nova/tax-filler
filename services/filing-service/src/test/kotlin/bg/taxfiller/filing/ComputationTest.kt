package bg.taxfiller.filing

import bg.taxfiller.filing.model.DocumentValues
import bg.taxfiller.security.Scopes
import io.kotest.matchers.collections.shouldContainExactly
import io.kotest.matchers.collections.shouldContainExactlyInAnyOrder
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.context.annotation.Import
import org.springframework.test.context.DynamicPropertyRegistry
import org.springframework.test.context.DynamicPropertySource
import org.springframework.test.web.servlet.get
import java.util.UUID

@SpringBootTest(properties = ["taxfiller.filing.consumer-enabled=false"])
@AutoConfigureMockMvc
@Import(FilingTestBeans::class)
class ComputationTest : CaseApiTestBase() {
    companion object {
        @JvmStatic
        @DynamicPropertySource
        fun database(registry: DynamicPropertyRegistry) {
            registry.add("spring.datasource.url") { FilingTestDatabase.url }
            registry.add("spring.flyway.default-schema") { FilingTestDatabase.schema }
        }
    }

    private fun storedCount(caseId: UUID) =
        jdbc
            .sql("select count(*) from computation where case_id = ?")
            .param(caseId)
            .query(Int::class.java)
            .single()

    @Test
    fun `the computation is stored with the pack version and served again while the case is unchanged`() {
        val owner = user()
        val case = newCase(owner)
        engine.packVersion = "2026.0.4"

        val first = body(getJson("/v1/cases/${case.id}/computation", bearer(owner)).andExpect { status { isOk() } })
        first["caseVersion"].asInt() shouldBe case.version
        first["rulePackVersion"].asText() shouldBe "2026.0.4"
        first["computation"]["tax"]["result"].asText() shouldBe "-100.00"
        engine.computeCalls.get() shouldBe 1

        engine.packVersion = "2026.0.5"
        val second = body(getJson("/v1/cases/${case.id}/computation", bearer(owner)))
        engine.computeCalls.get() shouldBe 1
        second["computedAt"].asText() shouldBe first["computedAt"].asText()
        second["rulePackVersion"].asText() shouldBe "2026.0.4"
        storedCount(case.id) shouldBe 1
    }

    @Test
    fun `the pack checksum is stored next to the version and served, empty when the engine sent none`() {
        val owner = user()
        val case = newCase(owner)
        val first = body(getJson("/v1/cases/${case.id}/computation", bearer(owner)).andExpect { status { isOk() } })
        first["rulePackChecksum"].asText() shouldBe "ab".repeat(32)
        jdbc
            .sql("select rule_pack_checksum from computation where case_id = ?")
            .param(case.id)
            .query(String::class.java)
            .single() shouldBe "ab".repeat(32)

        putAnswer(case.id, bearer(owner), "Q1", "b").andExpect { status { isOk() } }
        engine.packChecksum = null
        val second = body(getJson("/v1/cases/${case.id}/computation", bearer(owner)).andExpect { status { isOk() } })
        second["rulePackChecksum"].isNull shouldBe true
    }

    @Test
    fun `an obsolete answer is kept but never sent to the engine`() {
        val owner = user()
        val case = newCase(owner)
        putAnswer(case.id, bearer(owner), "Q1", "a").andExpect { status { isOk() } }
        putAnswer(case.id, bearer(owner), "Q2", "x").andExpect { status { isOk() } }
        putAnswer(case.id, bearer(owner), "Q1", "b").andExpect { status { isOk() } }

        getJson("/v1/cases/${case.id}/computation", bearer(owner)).andExpect { status { isOk() } }
        engine.lastInput!!.answers shouldBe mapOf("Q1" to "b")
        cases.obsoleteAnswerKeys(case.id) shouldBe setOf("Q2")
    }

    @Test
    fun `an answer change makes the next read compute again and an older result is never shown`() {
        val owner = user()
        val case = newCase(owner)
        getJson("/v1/cases/${case.id}/computation", bearer(owner)).andExpect { status { isOk() } }
        engine.computeCalls.get() shouldBe 1

        putAnswer(case.id, bearer(owner), "Q1", "b").andExpect { status { isOk() } }
        engine.down = true
        // the stored result belongs to the old version: with the engine down there is nothing to show
        getJson("/v1/cases/${case.id}/computation", bearer(owner)).andExpect {
            status { isServiceUnavailable() }
            jsonPath("$.code") { value("engine_unavailable") }
        }

        engine.down = false
        engine.taxResult = "25.00"
        val fresh = body(getJson("/v1/cases/${case.id}/computation", bearer(owner)).andExpect { status { isOk() } })
        fresh["caseVersion"].asInt() shouldBe version(case.id)
        fresh["caseVersion"].asInt() shouldBe case.version + 1
        fresh["computation"]["tax"]["result"].asText() shouldBe "25.00"
        engine.lastInput!!.answers shouldBe mapOf("Q1" to "b")
        storedCount(case.id) shouldBe 2
    }

    @Test
    fun `saving details recomputes`() {
        val owner = user()
        val case = newCase(owner)
        getJson("/v1/cases/${case.id}/computation", bearer(owner)).andExpect { status { isOk() } }
        putDetails(case.id, bearer(owner), """{"details":{"children.count":2,"advance.freelance":"300"}}""").andExpect { status { isOk() } }

        getJson("/v1/cases/${case.id}/computation", bearer(owner)).andExpect { status { isOk() } }
        engine.computeCalls.get() shouldBe 2
        engine.lastInput!!.details shouldBe mapOf("children.count" to "2", "advance.freelance" to "300.00")
    }

    @Test
    fun `the engine gets answers, items and details but no names, personal numbers or IBANs`() {
        val owner = user()
        val case = newCase(owner)
        putAnswer(case.id, bearer(owner), "Q1", "a").andExpect { status { isOk() } }
        val scanned = UUID.randomUUID()
        val typed = UUID.randomUUID()
        items.replaceForDocument(
            case.id,
            DocumentValues(
                scanned,
                "sb_45_1",
                scanned.toString(),
                mapOf(
                    "employer_eik" to "123456789",
                    "taxable_income" to "1000.00",
                    "employee_name" to "Тест Тестов",
                    "employee_egn" to person.egn,
                    "payout_iban" to person.iban,
                    "iban" to person.iban,
                    "flag" to true,
                ),
            ),
            UUID.fromString(owner),
        )
        items.replaceForDocument(case.id, DocumentValues(typed, "other", "typed", mapOf("amount" to "5.00")), UUID.fromString(owner))

        getJson("/v1/cases/${case.id}/computation", bearer(owner)).andExpect { status { isOk() } }

        val sent = engine.lastInput!!
        sent.answers shouldBe mapOf("Q1" to "a")
        sent.items.map { it.id to it.source } shouldContainExactlyInAnyOrder
            listOf(scanned.toString() to "SCANNED", typed.toString() to "TYPED")
        sent.items.first { it.id == scanned.toString() }.fields shouldBe
            mapOf("employer_eik" to "123456789", "taxable_income" to "1000.00", "flag" to "true")
        sent.items.first { it.id == typed.toString() }.fields shouldBe mapOf("amount" to "5.00")
    }

    @Test
    fun `engine down is 503 engine_unavailable and nothing is stored`() {
        val owner = user()
        val case = newCase(owner)
        engine.down = true
        getJson("/v1/cases/${case.id}/computation", bearer(owner)).andExpect {
            status { isServiceUnavailable() }
            jsonPath("$.code") { value("engine_unavailable") }
        }
        getJson("/v1/cases/${case.id}/missing", bearer(owner)).andExpect {
            status { isServiceUnavailable() }
            jsonPath("$.code") { value("engine_unavailable") }
        }
        storedCount(case.id) shouldBe 0
    }

    @Test
    fun `another user gets 404 and a delegate needs case read`() {
        val owner = user()
        val case = newCase(owner)
        for (path in listOf("computation", "missing")) {
            getJson("/v1/cases/${case.id}/$path", bearer(user())).andExpect {
                status { isNotFound() }
                jsonPath("$.code") { value("case_not_found") }
            }
            getJson("/v1/cases/${case.id}/$path", delegated(owner, Scopes.DOCUMENTS_READ)).andExpect {
                status { isForbidden() }
                jsonPath("$.code") { value("permission_missing") }
            }
            getJson("/v1/cases/${case.id}/$path", delegated(owner, Scopes.CASE_READ)).andExpect { status { isOk() } }
            getJson("/v1/cases/${UUID.randomUUID()}/$path", bearer(owner)).andExpect { status { isNotFound() } }
            mvc.get("/v1/cases/${case.id}/$path").andExpect { status { isUnauthorized() } }
        }
        engine.computeCalls.get() shouldBe 1
    }

    @Test
    fun `missing merges the engine's list with the taxpayer's own details`() {
        val owner = user()
        val case = newCase(owner)

        val before = body(getJson("/v1/cases/${case.id}/missing", bearer(owner)).andExpect { status { isOk() } })
        before["currency"].asText() shouldBe "EUR"
        before["case"]["version"].asInt() shouldBe case.version
        before["missing"].map { it["kind"].asText() + ":" + it["key"].asText() } shouldContainExactly
            listOf("QUESTION:Q3", "DETAIL:name", "DETAIL:egn", "DETAIL:address", "DETAIL:iban")
        before["missing"][0]["reason"]["en"].asText() shouldBe "missing"
        before["missing"][1]["reason"]["bg"].asText().isNotEmpty() shouldBe true

        putDetails(case.id, bearer(owner), fullDetails()).andExpect { status { isOk() } }
        val after = body(getJson("/v1/cases/${case.id}/missing", bearer(owner)))
        after["missing"].map { it["kind"].asText() + ":" + it["key"].asText() } shouldContainExactly listOf("QUESTION:Q3")
    }

    @Test
    fun `the IBAN is asked for only when the result is a refund`() {
        val owner = user()
        val case = newCase(owner)
        engine.taxResult = "40.00"
        putDetails(case.id, bearer(owner), """{"firstName":"Тест","lastName":"Тестов"}""").andExpect { status { isOk() } }

        val toPay = body(getJson("/v1/cases/${case.id}/missing", bearer(owner)))
        toPay["missing"].filter { it["kind"].asText() == "DETAIL" }.map { it["key"].asText() } shouldContainExactly listOf("egn", "address")

        // a refund after the next change: the IBAN joins the list
        engine.taxResult = "-40.00"
        putDetails(case.id, bearer(owner), """{"firstName":"Тест","lastName":"Тестов"}""").andExpect { status { isOk() } }
        val refund = body(getJson("/v1/cases/${case.id}/missing", bearer(owner)))
        refund["missing"].filter { it["kind"].asText() == "DETAIL" }.map { it["key"].asText() } shouldContainExactly
            listOf("egn", "address", "iban")
    }
}
