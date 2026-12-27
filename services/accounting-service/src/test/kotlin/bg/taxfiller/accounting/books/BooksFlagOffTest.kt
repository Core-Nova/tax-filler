package bg.taxfiller.accounting.books

import bg.taxfiller.accounting.BOOKKEEPING_OFF
import bg.taxfiller.accounting.CONSUMERS_OFF
import bg.taxfiller.accounting.RELAY_OFF
import bg.taxfiller.accounting.RESEAL_OFF
import bg.taxfiller.accounting.TestBeans
import bg.taxfiller.accounting.databaseProperties
import bg.taxfiller.accounting.someone
import bg.taxfiller.security.TestTokens
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.context.annotation.Import
import org.springframework.test.context.DynamicPropertyRegistry
import org.springframework.test.context.DynamicPropertySource
import org.springframework.test.web.servlet.MockMvc
import org.springframework.test.web.servlet.get
import org.springframework.test.web.servlet.post

/** `firm.bookkeeping` off: VAT and payroll work as before and nothing says that there are books. */
@SpringBootTest(properties = [CONSUMERS_OFF, RELAY_OFF, RESEAL_OFF, BOOKKEEPING_OFF])
@AutoConfigureMockMvc
@Import(TestBeans::class)
class BooksFlagOffTest {
    companion object {
        @JvmStatic
        @DynamicPropertySource
        fun database(registry: DynamicPropertyRegistry) = databaseProperties(registry)
    }

    @Autowired lateinit var mvc: MockMvc

    @Autowired lateinit var tokens: TestTokens

    @Test
    fun `the books answer 404 beside working VAT and payroll`() {
        val bearer = "Bearer ${tokens.member(someone(), someone(), listOf("partner"))}"
        listOf(
            "accounts",
            "entries",
            "posting-rules",
            "bank-movements",
            "assets",
            "months",
            "years",
            "trial-balance",
            "open-items",
        ).forEach { path ->
            mvc.get("/v1/books/$path") { header("Authorization", bearer) }.andExpect {
                status { isNotFound() }
                jsonPath("$.code") { value("not_found") }
            }
        }
        mvc.post("/v1/books/proposals") { header("Authorization", bearer) }.andExpect { status { isNotFound() } }
        mvc.get("/v1/payroll/runs") { header("Authorization", bearer) }.andExpect { status { isOk() } }
        mvc.get("/v1/record-kinds") { header("Authorization", bearer) }.andExpect {
            status { isOk() }
            jsonPath("$.kinds.length()") { value(8) }
        }
    }
}
