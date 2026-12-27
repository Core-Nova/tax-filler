package bg.taxfiller.engine

import bg.taxfiller.security.TestTokens
import com.fasterxml.jackson.databind.ObjectMapper
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.context.annotation.Import
import org.springframework.http.MediaType
import org.springframework.test.web.servlet.MockMvc
import org.springframework.test.web.servlet.get
import org.springframework.test.web.servlet.post

/**
 * TX03: `GET .../obligation-questions` and `POST .../obligations`. Stateless rule-pack data and computation: any person's
 * token. Behind flag `portal.obligations`, on here for everyone ([ObligationFlagOffTest]: off).
 */
@SpringBootTest(properties = ["taxfiller.engine.registry.flags.enabled=portal.obligations"])
@AutoConfigureMockMvc
@Import(EngineTokenConfig::class)
class ObligationApiTest {
    @Autowired lateinit var mvc: MockMvc

    @Autowired lateinit var tokens: TestTokens

    @Autowired lateinit var json: ObjectMapper

    private fun post(
        answers: Map<String, Any?>,
        asOf: String? = "2027-01-10",
        path: String = "/v1/BG/2026/obligations",
    ) = mvc.post(path) {
        header("Authorization", "Bearer ${tokens.user("user-1")}")
        contentType = MediaType.APPLICATION_JSON
        content = json.writeValueAsString(mapOf("asOf" to asOf, "answers" to answers))
    }

    @Test
    fun `the questions come in order with texts, conditions and amounts`() {
        mvc.get("/v1/BG/2026/obligation-questions") { header("Authorization", "Bearer ${tokens.user("user-1")}") }.andExpect {
            status { isOk() }
            jsonPath("$.currency") { value("EUR") }
            jsonPath("$.questions[0].key") { value("resident") }
            jsonPath("$.questions[0].askWhen") { isEmpty() }
            jsonPath("$.questions[1].askWhen[0].question") { value("resident") }
            jsonPath("$.questions[?(@.key == 'vat_limit_passed')].amounts[0].value") { value("51130.00") }
            jsonPath("$.questions[?(@.key == 'vat_limit_passed')].amounts[0].unit") { value("EUR") }
        }
    }

    @Test
    fun `an obligation says what, why, when, with what and what the product does`() {
        val answers = ObligationFixtures.filled(mapOf("work" to listOf("freelance"), "activity_from" to "2020-02-01"))
        post(answers).andExpect {
            status { isOk() }
            jsonPath("$.annualReturn.status") { value("required") }
            jsonPath("$.obligations[0].key") { value("monthly_declaration_1") }
            jsonPath("$.obligations[0].next.effectiveDue") { value("2027-01-25") }
            jsonPath("$.obligations[?(@.key == 'annual_return')].next.due") { value("2027-04-30") }
            jsonPath("$.obligations[?(@.key == 'annual_return')].next.effectiveDue") { value("2027-05-05") }
            jsonPath("$.obligations[?(@.key == 'annual_return')].reasons[0].questions[1]") { value("work") }
            jsonPath("$.obligations[?(@.key == 'annual_return')].support.level") { value("partly") }
            jsonPath("$.obligations[?(@.key == 'early_filing_discount')].amounts[0].unit") { value("percent") }
            jsonPath("$.obligations[?(@.key == 'annual_return')].documents[?(@.docType == 'smetka_izplateni_sumi')].known") { value(true) }
            jsonPath("$.obligations[?(@.key == 'annual_return')].documents[?(@.docType == 'rental_contract')]") { isEmpty() }
        }
    }

    @Test
    fun `a document an open question decides is kept and marked`() {
        val documents = "$.obligations[?(@.key == 'annual_return')].documents"
        post(mapOf("resident" to "yes", "work" to listOf("employed"), "loans" to "yes", "sold" to emptyList<String>())).andExpect {
            jsonPath("$documents[?(@.docType == 'loan_agreement')].certain") { value(true) }
            jsonPath("$documents[?(@.docType == 'loan_agreement')].known") { value(false) }
            jsonPath("$documents[?(@.docType == 'rental_contract')].certain") { value(false) }
            jsonPath("$documents[?(@.docType == 'broker_statement')]") { isEmpty() }
        }
    }

    @Test
    fun `the amounts are those in force on the day asked about`() {
        val answers = ObligationFixtures.filled(mapOf("uninsured" to "yes", "uninsured_from" to "2026-02-01"))
        val path = "$.obligations[?(@.key == 'uninsured_contributions')].amounts[0].value"
        post(answers, "2026-07-31").andExpect { jsonPath(path) { value("22.03") } }
        post(answers, "2026-08-01").andExpect { jsonPath(path) { value("24.81") } }
    }

    @Test
    fun `an open question makes the return undecided and a missing event date is asked for`() {
        post(mapOf("resident" to "yes", "gift" to "yes")).andExpect {
            status { isOk() }
            jsonPath("$.annualReturn.status") { value("undecided") }
            jsonPath("$.obligations[?(@.key == 'gift_declaration')].needsDate") { value("gift_on") }
            jsonPath("$.undecided[?(@.key == 'annual_return')].missing[0]") { value("work") }
        }
        post(ObligationFixtures.filled(emptyMap())).andExpect { jsonPath("$.annualReturn.status") { value("not_found") } }
    }

    @Test
    fun `an answer that does not fit is refused without repeating it`() {
        val cases =
            listOf(
                mapOf("resident" to "sample-secret") to "not_an_option",
                mapOf("work" to "employed") to "not_an_option",
                mapOf("gift_on" to "sample-secret") to "not_a_date",
                mapOf("sample-secret" to "yes") to "unknown_question",
            )
        cases.forEach { (answers, code) ->
            val body =
                post(answers)
                    .andExpect {
                        status { isBadRequest() }
                        jsonPath("$.code") { value("validation_failed") }
                        jsonPath("$.errors[0].code") { value(code) }
                    }.andReturn()
                    .response.contentAsString
            assertThat(body).doesNotContain("sample-secret")
        }
        post(emptyMap(), null).andExpect { status { isBadRequest() } }
        post(emptyMap(), "2050-01-01").andExpect { status { isBadRequest() } }
    }

    @Test
    fun `a pack without the file is not found and no token is refused`() {
        post(emptyMap(), "2026-01-10", "/v1/BG/2025/obligations").andExpect {
            status { isNotFound() }
            jsonPath("$.code") { value("obligations_not_defined") }
        }
        mvc.get("/v1/BG/2026/obligation-questions").andExpect { status { isUnauthorized() } }
    }
}

/** TX03: with `portal.obligations` off (the registry default) both routes are 404 for everyone. */
@SpringBootTest
@AutoConfigureMockMvc
@Import(EngineTokenConfig::class)
class ObligationFlagOffTest {
    @Autowired lateinit var mvc: MockMvc

    @Autowired lateinit var tokens: TestTokens

    @Test
    fun `neither route is found while the flag is off`() {
        val token = "Bearer ${tokens.user("user-1")}"
        mvc.get("/v1/BG/2026/obligation-questions") { header("Authorization", token) }.andExpect {
            status { isNotFound() }
            jsonPath("$.code") { value("not_found") }
        }
        mvc
            .post("/v1/BG/2026/obligations") {
                header("Authorization", token)
                contentType = MediaType.APPLICATION_JSON
                content = """{"asOf":"2027-01-10","answers":{}}"""
            }.andExpect { status { isNotFound() } }
    }
}
