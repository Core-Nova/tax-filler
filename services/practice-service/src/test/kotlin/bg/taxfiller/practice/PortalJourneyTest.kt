package bg.taxfiller.practice

import io.kotest.matchers.collections.shouldContainExactly
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import org.springframework.http.MediaType
import org.springframework.test.web.servlet.post

/**
 * AF62 and AF59 (flags `portal.public_page` and `portal.journey`, on here): the individual proposal drafted from the
 * page's services with its power of attorney, and the notice to the contacts who sign when either is sent. The power of
 * attorney in the portal itself is `PortalPoaTest`. Made-up names, random ids.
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
            putDetails(partner, details()).status shouldBe 200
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
}
