package bg.taxfiller.filing

import bg.taxfiller.filing.service.ProposalIntake
import bg.taxfiller.security.Scopes
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.context.annotation.Import
import org.springframework.http.MediaType
import org.springframework.test.context.DynamicPropertyRegistry
import org.springframework.test.context.DynamicPropertySource
import org.springframework.test.web.servlet.get
import org.springframework.test.web.servlet.put
import java.util.UUID

/** TX21: a document read as something else is kept on its tile or moved, against the database. */
@SpringBootTest(properties = ["taxfiller.filing.consumer-enabled=false"])
@AutoConfigureMockMvc
@Import(FilingTestBeans::class)
class DocumentPlacementTest : DocumentsTestBase() {
    companion object {
        @JvmStatic
        @DynamicPropertySource
        fun database(registry: DynamicPropertyRegistry) = registerDatabase(registry)
    }

    @Autowired lateinit var intake: ProposalIntake

    private fun place(
        auth: String,
        caseId: UUID,
        documentId: UUID,
        docType: String,
    ) = mvc.put("/v1/cases/$caseId/documents/$documentId/placement") {
        header("Authorization", auth)
        contentType = MediaType.APPLICATION_JSON
        content = """{"docType":"$docType"}"""
    }

    @Test
    fun `kept on another type its values are typed there, a new scan does not undo the choice`() {
        val owner = user()
        val case = newCase(owner)
        val doc = UUID.randomUUID()
        val auth = bearer(owner)
        val before = version(case.id)
        intake.handle("document.extracted", extractedEvent(case, doc, docType = "invoice"))

        place(auth, case.id, doc, "other").andExpect {
            status { isOk() }
            jsonPath("$.docType") { value("other") }
            jsonPath("$.readType") { value("invoice") }
        }
        version(case.id) shouldBe before
        intake.handle("document.extracted", extractedEvent(case, doc, docType = "invoice"))
        mvc.get("/v1/cases/${case.id}/documents") { header("Authorization", auth) }.andExpect {
            jsonPath("$.documents[0].docType") { value("invoice") }
            jsonPath("$.documents[0].placedType") { value("other") }
        }
        confirm(auth, case.id, doc, "{}").andExpect {
            status { isConflict() }
            jsonPath("$.code") { value("proposal_not_confirmable") }
        }
        manual(auth, case.id, doc, "other", """{"description":"Kept"}""").andExpect { status { isOk() } }
        place(auth, case.id, doc, "invoice").andExpect {
            status { isConflict() }
            jsonPath("$.code") { value("proposal_already_confirmed") }
        }
    }

    @Test
    fun `a stranger finds no case, a reader may not move, a document nobody read is not found`() {
        val owner = user()
        val case = newCase(owner)
        val doc = UUID.randomUUID()
        intake.handle("document.extracted", extractedEvent(case, doc, docType = "invoice"))
        place(bearer(user()), case.id, doc, "other").andExpect { status { isNotFound() } }
        val reader = delegated(owner, user(), Scopes.DOCUMENTS_READ, Scopes.CASE_READ)
        place(reader, case.id, doc, "other").andExpect { status { isForbidden() } }
        place(bearer(owner), case.id, UUID.randomUUID(), "other").andExpect {
            status { isNotFound() }
            jsonPath("$.code") { value("proposal_not_found") }
        }
    }
}
