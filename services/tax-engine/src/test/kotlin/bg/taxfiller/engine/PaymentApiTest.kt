package bg.taxfiller.engine

import bg.taxfiller.security.TestTokens
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.context.annotation.Import
import org.springframework.test.web.servlet.MockMvc
import org.springframework.test.web.servlet.get

/**
 * AF60: `GET /v1/{country}/{year}/payment`, the payment details of a year's return from the pack's `payment.yaml`. Rule
 * pack data: any person's token reads it (owner, delegate); a machine token is refused (no service hop declares it).
 * Behind flag `portal.return_summary`, on here for everyone ([PaymentFlagOffTest]: off).
 */
@SpringBootTest(properties = ["taxfiller.engine.registry.flags.enabled=portal.return_summary"])
@AutoConfigureMockMvc
@Import(EngineTokenConfig::class)
class PaymentApiTest {
    @Autowired lateinit var mvc: MockMvc

    @Autowired lateinit var tokens: TestTokens

    private fun get(
        path: String,
        token: String = tokens.user("user-1"),
    ) = mvc.get(path) { header("Authorization", "Bearer $token") }

    @Test
    fun `the 2026 payment details come with the due date, the discount and the refund text resolved`() {
        get("/v1/BG/2026/payment").andExpect {
            status { isOk() }
            jsonPath("$.taxYear") { value(2026) }
            jsonPath("$.currency") { value("EUR") }
            jsonPath("$.packVersion") { value("2026.5.1") }
            jsonPath("$.annualReturn.payee.en") { value("National Revenue Agency") }
            jsonPath("$.annualReturn.iban") { value("BG00XXXX00000000000000") }
            jsonPath("$.annualReturn.paymentCode") { value("110000") }
            jsonPath("$.annualReturn.due") { value("2027-04-30") }
            jsonPath("$.annualReturn.discount.rate") { value("5") }
            jsonPath("$.annualReturn.discount.cap") { value("255.65") }
            jsonPath("$.annualReturn.discount.until") { value("2027-03-31") }
            jsonPath("$.annualReturn.discount.condition.bg") { exists() }
            jsonPath("$.annualReturn.discount.verify") { value(true) }
            jsonPath("$.annualReturn.refundText.en") { exists() }
            jsonPath("$.annualReturn.verify") { value(true) }
        }
    }

    @Test
    fun `a year whose pack has no payment file, an unknown year and an unknown country are not found`() {
        get("/v1/BG/2025/payment").andExpect {
            status { isNotFound() }
            jsonPath("$.code") { value("payment_not_defined") }
        }
        get("/v1/BG/2019/payment").andExpect {
            status { isNotFound() }
            jsonPath("$.code") { value("tax_year_not_supported") }
        }
        get("/v1/ZZ/2026/payment").andExpect {
            status { isNotFound() }
            jsonPath("$.code") { value("jurisdiction_not_supported") }
        }
    }

    @Test
    fun `a person or a delegate reads it, no token and a machine token are refused`() {
        get("/v1/BG/2026/payment", tokens.delegated("client-1", "accountant-1", setOf("documents:read"), setOf(2026))).andExpect {
            status { isOk() }
        }
        mvc.get("/v1/BG/2026/payment").andExpect { status { isUnauthorized() } }
        get("/v1/BG/2026/payment", tokens.service("taxfiller-filing-service", setOf("deadlines:read"), "tax-engine")).andExpect {
            status { isForbidden() }
            jsonPath("$.code") { value("service_route_required") }
        }
    }
}

/** AF60: with `portal.return_summary` off (the registry default) the payment details are 404 for everyone. */
@SpringBootTest
@AutoConfigureMockMvc
@Import(EngineTokenConfig::class)
class PaymentFlagOffTest {
    @Autowired lateinit var mvc: MockMvc

    @Autowired lateinit var tokens: TestTokens

    @Test
    fun `the payment details are not found while the flag is off`() {
        mvc.get("/v1/BG/2026/payment") { header("Authorization", "Bearer ${tokens.user("user-1")}") }.andExpect {
            status { isNotFound() }
            jsonPath("$.code") { value("not_found") }
            jsonPath("$.annualReturn") { doesNotExist() }
        }
    }
}
