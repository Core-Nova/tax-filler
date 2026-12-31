package bg.taxfiller.practice

import bg.taxfiller.messaging.PracticeEvents
import io.kotest.matchers.collections.shouldContainExactly
import io.kotest.matchers.shouldBe
import io.kotest.matchers.string.shouldNotContain
import org.junit.jupiter.api.Test
import org.springframework.http.MediaType
import org.springframework.test.web.servlet.post

/**
 * AF56, AF59, AF62 end to end inside practice-service: identity's verified sign-up makes a prospect with a lead and an
 * active portal access; the firm drafts the individual proposal for the tax year from its page and sends it; she reads
 * and signs it in the portal; the prospect becomes a client and `practice.proposal.signed.v1` names the engagement of
 * the personal return for that tax year (work-service's `JobFactory` makes the return job from it). Made-up names,
 * random ids; nothing personal goes into an event.
 */
class SelfSignupJourneyTest : JourneyTestBase() {
    @Test
    fun `a sign-up becomes a client with a personal return engagement for the tax year once she signs`() {
        val firm = newFirm()
        val partner = partner(firm)
        // V44: she is a consumer, so the firm has to say who it is before it can send her a proposal
        putDetails(partner, details()).status shouldBe 200
        val service = pricedService(partner, "personal_return", "150.00")
        openPage(partner, listOf(service.id))
        val account = someone()
        val signup = knownSignup(firm, account)
        verified(firm, signup)
        val row = selfSignupRow(firm, signup)!!
        val clientId = row["clientId"] as String
        get("clients/$clientId", partner).body!!["status"]["key"].asText() shouldBe "prospect"
        get("leads/${row["leadId"]}", partner).body!!["data"]["referralSource"].asText() shouldBe "self_signup"

        val proposal = individualProposal(partner, clientId, 2026)
        proposal.status shouldBe 201
        proposal.body!!["data"]["lines"].single()["period"].asText() shouldBe "2026"
        val sent = send(proposal.id, partner, proposal.ifMatch())
        sent.status shouldBe 200
        notices(firm, "practice.proposal.to_sign").single()["recipientIds"].map { it.asText() } shouldContainExactly listOf(account)

        val her = tokens.member(account, firm, listOf("contact"))
        val hash = sent.body!!["data"]["contentHash"].asText()
        val consumer = portalGet("clients/$clientId/proposals", her).body!!["items"].single()["consumer"]
        // she asks for an early start with both statements; without them the engagement waits (ConsumerContractTest)
        val body =
            mapOf(
                "consent" to true,
                "signerName" to "Example Person",
                "contentHash" to hash,
                "ipHash" to "a".repeat(64),
                "consumerInformationHash" to consumer["informationHash"].asText(),
                "expressRequest" to mapOf("textVersion" to consumer["expressRequest"]["version"].asText()),
                "withdrawalAcknowledgement" to mapOf("textVersion" to consumer["withdrawalAcknowledgement"]["version"].asText()),
            )
        portalPost("proposals/${proposal.id}/accept", her, body).status shouldBe 200

        get("clients/$clientId", partner).body!!["status"]["key"].asText() shouldBe "client"
        val moved = outboxEvents(PracticeEvents.CLIENT_STATUS_CHANGED, clientId).single()
        moved["to"].asText() shouldBe "client"
        val signed = outboxEvents(PracticeEvents.PROPOSAL_SIGNED, clientId).single()
        val engagement = signed["engagements"].single()
        engagement["serviceKey"].asText() shouldBe "personal_return"
        engagement["period"].asText() shouldBe "2026"
        engagement["entityId"].asText() shouldBe proposal.body!!["data"]["entityId"].asText()
        signed.toString() shouldNotContain "Example Person"
        signed.toString() shouldNotContain "@example.test"
    }

    private fun individualProposal(
        who: Member,
        clientId: String,
        year: Int,
    ): Answer =
        read(
            mvc
                .post("/v1/clients/$clientId/individual-proposal") {
                    header("Authorization", "Bearer ${who.token}")
                    contentType = MediaType.APPLICATION_JSON
                    content = """{"year":$year}"""
                }.andReturn()
                .response,
        )
}
