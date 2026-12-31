package bg.taxfiller.practice

import bg.taxfiller.messaging.Event
import bg.taxfiller.practice.event.SelfSignupListener
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.context.annotation.Import
import org.springframework.http.MediaType
import org.springframework.test.web.servlet.get
import org.springframework.test.web.servlet.post
import org.springframework.test.web.servlet.put
import java.util.UUID

/**
 * AF56, AF59, AF62 with `portal.public_page`, `portal.self_signup` and `portal.journey` off (the default): the new routes
 * (the news consent too) are 404, a verified sign-up is passed over without asking identity or recording anything, and sending a proposal or a
 * power of attorney tells no contact. Everything else answers as before.
 */
@SpringBootTest(properties = [CONSUMERS_OFF, RELAY_OFF, "taxfiller.practice.flags.enabled=firm.practice", ESIGN_ON])
@AutoConfigureMockMvc
@Import(TestBeans::class)
class JourneyFlagOffTest : PracticeTestBase() {
    @Autowired lateinit var selfSignups: FakeSelfSignups

    @Autowired lateinit var signupListener: SelfSignupListener

    @Test
    fun `the public page, the individual proposal and the portal powers of attorney are 404`() {
        val firm = newFirm()
        val partner = partner(firm)
        val client = newClient(partner)
        get("public-page", partner).status shouldBe 404
        // V45: the firm's legal details answer only while a feature that needs them is on
        get("firm-legal-details", partner).status shouldBe 404
        get("poas/${someone()}/text", partner).status shouldBe 404
        read(
            mvc
                .put("/v1/public-page") {
                    header("Authorization", "Bearer ${partner.token}")
                    contentType = MediaType.APPLICATION_JSON
                    content = """{"enabled":false}"""
                }.andReturn()
                .response,
        ).status shouldBe 404
        read(mvc.get("/v1/public/firms/any-firm-page").andReturn().response).status shouldBe 404
        // an open page written before the flag went off is not shown, by address or by firm id
        inFirm(firm) {
            jdbc
                .sql(
                    "insert into firm_public_page (firm_id, enabled, slug, updated_at, updated_by) values (?, true, ?, now(), ?)",
                ).params(UUID.fromString(firm), "off-" + firm.take(8), partner.sub)
                .update()
        }
        read(mvc.get("/v1/public/firms/off-${firm.take(8)}").andReturn().response).status shouldBe 404
        read(mvc.get("/v1/public/firms/by-id/$firm").andReturn().response).status shouldBe 404
        read(
            mvc
                .post("/v1/clients/${client.id}/individual-proposal") {
                    header("Authorization", "Bearer ${partner.token}")
                    contentType = MediaType.APPLICATION_JSON
                    content = """{"year":2026}"""
                }.andReturn()
                .response,
        ).status shouldBe 404
        val contact = tokens.member(someone(), firm, listOf("contact"))
        read(mvc.get("/v1/portal/poas?client=${client.id}") { header("Authorization", "Bearer $contact") }.andReturn().response)
            .status shouldBe 404
        read(mvc.get("/v1/portal/news-consent?client=${client.id}") { header("Authorization", "Bearer $contact") }.andReturn().response)
            .status shouldBe 404
        read(
            mvc
                .put("/v1/portal/news-consent?client=${client.id}") {
                    header("Authorization", "Bearer $contact")
                    contentType = MediaType.APPLICATION_JSON
                    content = """{"decision":"withdrawn"}"""
                }.andReturn()
                .response,
        ).status shouldBe 404
    }

    @Test
    fun `a verified sign-up is passed over, and sending a power of attorney tells nobody`() {
        val firm = newFirm()
        val partner = partner(firm)
        val signup = UUID.randomUUID()
        val payload = mapOf("firmId" to firm, "signupId" to signup.toString(), "eventId" to someone())
        signupListener.onVerified(Event(SelfSignupListener.SUBJECT, json.writeValueAsBytes(payload), someone(), 1))
        selfSignups.asked.contains(signup) shouldBe false
        inFirm(firm) { jdbc.sql("select count(*) from self_signup").query(Int::class.java).single() } shouldBe 0

        val client = newClient(partner)
        val entity = create("entities", partner, mapOf("clientId" to client.id, "name" to "Example Person", "entityKind" to "person"))
        val poa = create("poas", partner, mapOf("clientId" to client.id, "entityId" to entity.id, "scope" to "tax_authority"))
        move("poas/${poa.id}", partner, poa.ifMatch(), "signing").status shouldBe 200
        jdbc
            .sql("select count(*) from outbox_event where subject = 'notify.requested' and payload ->> 'firmId' = ?")
            .param(firm)
            .query(Int::class.java)
            .single() shouldBe 0
    }
}
