package bg.taxfiller.work

import io.kotest.matchers.nulls.shouldBeNull
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.context.annotation.Import

/** `portal.return_documents` and `portal.journey` off (AF58-AF60): no return request, no line routes, no plan, no returns. */
@SpringBootTest(properties = [CONSUMERS_OFF, RELAY_OFF, "taxfiller.work.flags.enabled=firm.work,firm.document_requests", SWEEP_OFF])
@AutoConfigureMockMvc
@Import(TestBeans::class)
class ReturnFlagOffTest : ReturnTestBase() {
    @Test
    fun `a firm client's case makes no request`() {
        val firm = newFirm()
        val caseId = someone()
        requires(caseId, "employer_cert" to 1)
        caseCreated(firm, someone(), caseId)
        syncNow()
        returnRequest(firm, caseId).shouldBeNull()
    }

    @Test
    fun `the line routes are 404 and a general request keeps working`() {
        val firm = newFirm()
        val client = someone()
        val contact = contact(firm, client, listOf("upload"))
        val partner = partner(firm)
        val request =
            create(
                "requests",
                partner,
                mapOf(
                    "title" to "Documents",
                    "clientId" to client,
                    "channels" to listOf("portal"),
                    "items" to listOf(mapOf("title" to "Bank statements")),
                ),
            )
        request.status shouldBe 201
        val item = request.body!!["data"]["items"][0]["id"].asText()
        postAt("portal/requests/${request.id}/items/$item/dont-have", contact, request.ifMatch(), null).status shouldBe 404
        postAt("requests/${request.id}/items/$item/accept", partner, request.ifMatch(), null).status shouldBe 404
        val line = get("portal/requests", contact).body!!["items"][0]["lines"][0]
        line.has("state") shouldBe false
    }

    @Test
    fun `a personal return job is made as before and the portal's returns are 404`() {
        val firm = newFirm()
        val client = someone()
        caseCreated(firm, client)
        signed(firm, client)
        val job = jobsOf(firm, client).single()
        job["data"].has("caseId") shouldBe false
        job["data"].has("holds") shouldBe false
        job["data"].has("due") shouldBe false
        get("portal/returns?client=$client", contact(firm, client, listOf("approve"))).status shouldBe 404
    }
}
