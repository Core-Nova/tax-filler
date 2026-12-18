package bg.taxfiller.identity

import bg.taxfiller.identity.controller.LegalController
import bg.taxfiller.identity.model.LegalDocument
import bg.taxfiller.identity.model.LoadedLegalCatalogue
import bg.taxfiller.identity.service.LegalDocumentService
import org.junit.jupiter.api.Test
import org.springframework.test.web.servlet.get
import org.springframework.test.web.servlet.setup.MockMvcBuilders
import java.time.LocalDate

/** V05: a version in force carries its date in `Legal-Effective-Date` (the packaged drafts have none yet). */
class LegalEffectiveDateTest {
    private val terms = LegalDocument("terms", "terms-of-service", "2027-01", LocalDate.of(2027, 2, 1), listOf("bg", "en"))
    private val catalogue =
        LoadedLegalCatalogue(listOf("bg", "en"), listOf(terms), mapOf(("terms" to "bg") to "# Условия", ("terms" to "en") to "# Terms"))
    private val mvc = MockMvcBuilders.standaloneSetup(LegalController(LegalDocumentService(catalogue))).build()

    @Test
    fun `a document in force answers its version and effective date`() {
        mvc.get("/legal/terms") { param("lang", "en") }.andExpect {
            status { isOk() }
            header { string("Legal-Version", "2027-01") }
            header { string("Legal-Effective-Date", "2027-02-01") }
            header { string("ETag", "\"terms-en-2027-01\"") }
            content { string("# Terms") }
        }
        mvc.get("/legal").andExpect {
            jsonPath("$.documents[0].effective") { value("2027-02-01") }
        }
    }
}
