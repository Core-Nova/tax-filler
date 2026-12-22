package bg.taxfiller.practice

import bg.taxfiller.messaging.PracticeEvents
import io.kotest.matchers.collections.shouldContainExactly
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import org.springframework.http.MediaType
import org.springframework.test.web.servlet.post

/**
 * AF62 and AF59 (flags `portal.public_page` and `portal.journey`, on here): the individual proposal drafted from the
 * page's services with its power of attorney, the notice to the contacts who sign when either is sent, and the power of
 * attorney signed in the portal. Made-up names, random ids.
 */
class PortalJourneyTest : JourneyTestBase() {
    private inner class Person {
        val firm = newFirm()
        val partner = partner(firm)
        val account = someone()
        val contactToken = tokens.member(account, firm, listOf("contact"))
        val clientId: String
        val contactId: String

        init {
            val service = pricedService(partner, "annual_return", "180.00")
            openPage(partner, listOf(service.id), mapOf("poaWithProposal" to true))
            val signup = knownSignup(firm, account)
            verified(firm, signup)
            val row = selfSignupRow(firm, signup)!!
            clientId = row["clientId"] as String
            contactId = row["contactId"] as String
        }

        fun proposal(who: Member = partner): Answer =
            read(
                mvc
                    .post("/v1/clients/$clientId/individual-proposal") {
                        header("Authorization", "Bearer ${who.token}")
                        contentType = MediaType.APPLICATION_JSON
                        content = """{"year":2026}"""
                    }.andReturn()
                    .response,
            )

        fun poaId(): String =
            get("poas?client=$clientId", partner)
                .body!!["items"]
                .single()["id"]
                .asText()
    }

    @Test
    fun `the individual proposal has one line per page service at its default fee, a signer and a power of attorney draft`() {
        val p = Person()
        val proposal = p.proposal()
        proposal.status shouldBe 201
        val data = proposal.body!!["data"]
        data["clientId"].asText() shouldBe p.clientId
        data["recipientId"].asText() shouldBe p.contactId
        data["letter"].asText().isNotBlank() shouldBe true
        data["title"].asText().endsWith("2026") shouldBe true
        data["lines"].map { it["serviceKey"].asText() } shouldContainExactly listOf("annual_return")
        data["lines"][0]["fee"]["amount"].asText() shouldBe "180.00"
        proposal.body!!["status"]["key"].asText() shouldBe "draft"
        val poa = get("poas/${p.poaId()}", p.partner).body!!
        poa["data"]["scope"].asText() shouldBe "tax_authority"
        poa["data"]["entityId"].asText() shouldBe data["entityId"].asText()
    }

    @Test
    fun `the individual proposal needs proposal write on a visible client and a page with priced services`() {
        val p = Person()
        p.proposal(member(p.firm, "reception")).status shouldBe 403
        p.proposal(partner(newFirm())).status shouldBe 404
        putPage(p.partner, mapOf("enabled" to true, "slug" to slugFor(p.firm)), "\"1\"").status shouldBe 200
        val empty = p.proposal()
        empty.status shouldBe 400
        empty.body!!["errors"][0]["field"].asText() shouldBe "lines"
    }

    @Test
    fun `sending the proposal or the power of attorney tells the contacts who may sign`() {
        val p = Person()
        val proposal = p.proposal()
        send(proposal.id, p.partner, proposal.ifMatch()).status shouldBe 200
        val poa = get("poas/${p.poaId()}", p.partner)
        move("poas/${poa.id}", p.partner, poa.ifMatch(), "signing").status shouldBe 200

        val sent = notices(p.firm, "practice.proposal.to_sign")
        sent.map { it["refs"].fieldNames().asSequence().toSet() } shouldContainExactly
            listOf(setOf("proposalId", "clientId"), setOf("poaId", "proposalId", "clientId"))
        sent[1]["refs"]["proposalId"].asText() shouldBe proposal.id
        sent.forEach {
            it["recipientIds"].map { id -> id.asText() } shouldContainExactly listOf(p.account)
            it["recipientAudience"].asText() shouldBe "contact"
        }
    }

    @Test
    fun `the contact reads the power of attorney with its hash and accepts it once`() {
        val p = Person()
        p.proposal().status shouldBe 201
        val draft = get("poas/${p.poaId()}", p.partner)
        portalGet("poas?client=${p.clientId}", p.contactToken).body!!["items"].size() shouldBe 0
        move("poas/${draft.id}", p.partner, draft.ifMatch(), "signing").status shouldBe 200

        val item = portalGet("poas?client=${p.clientId}", p.contactToken).body!!["items"].single()
        item["status"].asText() shouldBe "signing"
        val hash = item["contentHash"].asText()
        sign(p, draft.id, mapOf("consent" to false, "signerName" to "Example Person", "contentHash" to hash)).status shouldBe 400
        sign(p, draft.id, body("0".repeat(64))).code shouldBe "content_changed"

        val signed = sign(p, draft.id, body(hash))
        signed.status shouldBe 200
        signed.body!!["status"].asText() shouldBe "signed"
        signed.body!!["signerName"].asText() shouldBe "Example Person"
        sign(p, draft.id, body(hash)).body!!["status"].asText() shouldBe "signed"
        get("poas/${draft.id}", p.partner).body!!["data"]["signedOn"].isTextual shouldBe true
        outboxEvents(PracticeEvents.POA_SIGNED, p.clientId).size shouldBe 1
    }

    @Test
    fun `only a contact of the client with sign accepts, and only a contact of it lists`() {
        val p = Person()
        p.proposal().status shouldBe 201
        val draft = get("poas/${p.poaId()}", p.partner)
        move("poas/${draft.id}", p.partner, draft.ifMatch(), "signing").status shouldBe 200
        val hash = portalGet("poas?client=${p.clientId}", p.contactToken).body!!["items"][0]["contentHash"].asText()

        val uploader = contactOf(p.partner, p.clientId)
        val access =
            create(
                "portal-access",
                p.partner,
                mapOf(
                    "clientId" to p.clientId,
                    "contactId" to uploader.id,
                    "rights" to listOf("upload"),
                ),
            )
        val uploaderAccount = someone()
        joinPortal(access, p.partner, uploaderAccount).status shouldBe 200
        val uploaderToken = tokens.member(uploaderAccount, p.firm, listOf("contact"))
        portalGet("poas?client=${p.clientId}", uploaderToken).status shouldBe 200
        portalPost("poas/${draft.id}/sign", uploaderToken, body(hash)).status shouldBe 403

        val stranger = tokens.member(someone(), p.firm, listOf("contact"))
        portalGet("poas?client=${p.clientId}", stranger).status shouldBe 404
        portalPost("poas/${draft.id}/sign", stranger, body(hash)).status shouldBe 404
        portalPost("poas/${draft.id}/sign", p.partner.token, body(hash)).status shouldBe 403
        portalPost("poas/${draft.id}/sign", null, body(hash)).status shouldBe 401
        portalGet("poas?client=${p.clientId}", tokens.member(p.account, newFirm(), listOf("contact"))).status shouldBe 404
    }

    private fun body(hash: String) =
        mapOf(
            "consent" to true,
            "signerName" to "Example Person",
            "contentHash" to hash,
            "ipHash" to "b".repeat(64),
        )

    private fun sign(
        p: Person,
        id: String,
        body: Map<String, Any?>,
    ) = portalPost("poas/$id/sign", p.contactToken, body)
}
