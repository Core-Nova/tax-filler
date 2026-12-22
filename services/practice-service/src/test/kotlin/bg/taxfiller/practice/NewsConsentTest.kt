package bg.taxfiller.practice

import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import org.springframework.http.MediaType
import org.springframework.test.web.servlet.put

/**
 * AF56 (flag `portal.self_signup`, on here): the news consent she gave at sign-up is hers to read and withdraw (or give
 * again) in the portal, and the firm sees her last decision on the contact, which no member can write. Nothing of it
 * goes out as an event or a notice. Made-up names, random ids.
 */
class NewsConsentTest : JourneyTestBase() {
    private inner class Person(
        consent: Boolean?,
    ) {
        val firm = newFirm()
        val partner = partner(firm)
        val account = someone()
        val token = tokens.member(account, firm, listOf("contact"))
        val clientId: String
        val contactId: String

        init {
            openPage(partner, emptyList())
            val signup = knownSignup(firm, account, newsConsent = consent)
            verified(firm, signup)
            val row = selfSignupRow(firm, signup)!!
            clientId = row["clientId"] as String
            contactId = row["contactId"] as String
        }

        fun decide(
            decision: String,
            bearer: String = token,
        ): Answer =
            read(
                mvc
                    .put("/v1/portal/news-consent?client=$clientId") {
                        header("Authorization", "Bearer $bearer")
                        contentType = MediaType.APPLICATION_JSON
                        content = """{"decision":"$decision"}"""
                    }.andReturn()
                    .response,
            )
    }

    @Test
    fun `she reads the consent she gave, withdraws it and the firm sees the withdrawal on the contact`() {
        val p = Person(consent = true)
        val given = portalGet("news-consent?client=${p.clientId}", p.token)
        given.status shouldBe 200
        given.body!!["decision"].asText() shouldBe "given"
        get("contacts/${p.contactId}", p.partner).body!!["data"]["newsConsent"]["decision"].asText() shouldBe "given"

        val withdrawn = p.decide("withdrawn")
        withdrawn.status shouldBe 200
        withdrawn.body!!["decision"].asText() shouldBe "withdrawn"
        p.decide("withdrawn").body!!["decision"].asText() shouldBe "withdrawn"
        inFirm(p.firm) { jdbc.sql("select count(*) from contact_consent").query(Int::class.java).single() } shouldBe 2
        get("contacts/${p.contactId}", p.partner).body!!["data"]["newsConsent"]["decision"].asText() shouldBe "withdrawn"

        p.decide("given").body!!["decision"].asText() shouldBe "given"
        p.decide("maybe").status shouldBe 400
        jdbc
            .sql("select count(*) from outbox_event where subject <> 'notify.requested' and payload::text like '%newsConsent%'")
            .query(Int::class.java)
            .single() shouldBe 0
    }

    @Test
    fun `without a decision there is nothing to withdraw, and only her own access in the group answers`() {
        val p = Person(consent = null)
        portalGet("news-consent?client=${p.clientId}", p.token).body!!["decision"].isNull shouldBe true
        p.decide("withdrawn").body!!["decision"].isNull shouldBe true
        get("contacts/${p.contactId}", p.partner).body!!["data"].has("newsConsent") shouldBe false

        val stranger = tokens.member(someone(), p.firm, listOf("contact"))
        portalGet("news-consent?client=${p.clientId}", stranger).status shouldBe 404
        portalGet("news-consent?client=${p.clientId}", null).status shouldBe 401
    }

    @Test
    fun `a member cannot write the consent on the contact`() {
        val p = Person(consent = true)
        val contact = get("contacts/${p.contactId}", p.partner)
        val patched =
            patch(
                "contacts/${p.contactId}",
                p.partner,
                contact.ifMatch(),
                mapOf("newsConsent" to mapOf("decision" to "withdrawn")),
            )
        patched.body!!["data"]["newsConsent"]["decision"].asText() shouldBe "given"
    }
}
