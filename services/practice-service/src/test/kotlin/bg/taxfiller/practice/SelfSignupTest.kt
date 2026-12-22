package bg.taxfiller.practice

import bg.taxfiller.messaging.PracticeEvents
import bg.taxfiller.practice.event.OutboxPracticeEventRecorder
import bg.taxfiller.practice.model.SelfSignupUnavailableException
import io.kotest.assertions.throwables.shouldThrow
import io.kotest.matchers.collections.shouldContainExactly
import io.kotest.matchers.shouldBe
import io.kotest.matchers.string.shouldNotContain
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.extension.ExtendWith
import org.springframework.boot.test.system.CapturedOutput
import org.springframework.boot.test.system.OutputCaptureExtension
import java.util.UUID

/**
 * AF56 (flags `portal.public_page` and `portal.self_signup`, on here): identity's verified sign-up becomes a prospect
 * client group, its person entity and contact, a `new` lead from the public page and an active portal access, once; the
 * firm hears of it; nothing personal reaches an event, a notice or a log line. AF62: the lead shows where it came from.
 */
@ExtendWith(OutputCaptureExtension::class)
class SelfSignupTest : JourneyTestBase() {
    private inner class Setup {
        val firm = newFirm()
        val partner = partner(firm)
        val owner = accountant(firm)
    }

    @Test
    fun `a verified sign-up makes the prospect, its lead and an active portal access, and tells the lead owner`(output: CapturedOutput) {
        val f = Setup()
        openPage(f.partner, emptyList(), mapOf("leadOwnerId" to f.owner.sub))
        val account = someone()
        val signup = knownSignup(f.firm, account, newsConsent = true)
        verified(f.firm, signup)

        val row = selfSignupRow(f.firm, signup)!!
        row["status"] shouldBe "joined"
        val client = get("clients/${row["clientId"]}", f.partner).body!!
        client["status"]["key"].asText() shouldBe "prospect"
        client["data"]["kind"].asText() shouldBe "person"
        client["data"]["referralSource"].asText() shouldBe "self_signup"
        val contact = get("contacts/${row["contactId"]}", f.partner).body!!
        contact["data"]["email"].asText() shouldBe selfSignups.known[signup]!!.email
        val entityId = contact["data"]["roles"][0]["entityId"].asText()
        get("entities/$entityId", f.partner).body!!["data"]["entityKind"].asText() shouldBe "person"

        val lead = get("leads/${row["leadId"]}", f.partner).body!!
        lead["status"]["key"].asText() shouldBe "new"
        lead["data"]["referralSource"].asText() shouldBe "self_signup"
        lead["data"]["origin"]["kind"].asText() shouldBe "public_page"
        lead["data"]["origin"]["pageVersion"].asInt() shouldBe 1
        lead["data"]["ownerId"].asText() shouldBe f.owner.sub
        lead["data"]["clientId"].asText() shouldBe row["clientId"]

        val access = get("portal-access/${row["portalAccessId"]}", f.partner).body!!
        access["status"]["key"].asText() shouldBe "active"
        access["data"]["accountId"].asText() shouldBe account
        access["data"]["origin"].asText() shouldBe "self_signup"
        access["data"]["rights"].map { it.asText() } shouldContainExactly listOf("approve", "pay", "sign", "upload")
        get("leads/${row["leadId"]}/history", f.partner).body!!["items"][0]["actorId"].asText() shouldBe "system"

        val changed = outboxEvents(PracticeEvents.PORTAL_ACCESS_CHANGED, row["clientId"] as String).single()
        changed["origin"].asText() shouldBe "self_signup"
        changed["active"].asBoolean() shouldBe true
        val joined = outboxEvents(OutboxPracticeEventRecorder.CLIENT_SELF_SIGNED_UP, row["clientId"] as String).single()
        joined["leadId"].asText() shouldBe row["leadId"]
        joined["source"].asText() shouldBe "public_page"
        notices(f.firm, "practice.lead.self_signup").single().let {
            it["recipientIds"].map { id -> id.asText() } shouldContainExactly listOf(f.owner.sub)
            it["recipientAudience"].asText() shouldBe "member"
        }
        consentOf(f.firm, row["contactId"] as String) shouldBe "given"

        // the contact may use the portal for this client group at once
        val contactToken = tokens.member(account, f.firm, listOf("contact"))
        portalGet("clients/${row["clientId"]}/proposals", contactToken).status shouldBe 200

        val person = selfSignups.known[signup]!!
        practiceOutbox(f.firm).forEach { payload ->
            payload shouldNotContain person.email
            payload shouldNotContain person.displayName!!
        }
        output.all shouldNotContain person.email
        output.all shouldNotContain person.displayName!!
    }

    @Test
    fun `without an owner the page's members hear of it, and without them every member who manages the firm`() {
        val f = Setup()
        val named = accountant(f.firm)
        openPage(f.partner, emptyList(), mapOf("notifyMemberIds" to listOf(named.sub)))
        verified(f.firm, knownSignup(f.firm))
        notices(f.firm, "practice.lead.self_signup").single()["recipientIds"].map { it.asText() } shouldContainExactly listOf(named.sub)

        putPage(f.partner, mapOf("enabled" to true, "slug" to slugFor(f.firm)), "\"1\"").status shouldBe 200
        val signup = knownSignup(f.firm)
        verified(f.firm, signup)
        val lead = get("leads/${selfSignupRow(f.firm, signup)!!["leadId"]}", f.partner).body!!
        lead["data"]["ownerId"] shouldBe null
        lead["data"]["origin"]["pageVersion"].asInt() shouldBe 2
        notices(f.firm, "practice.lead.self_signup").last()["recipientIds"].map { it.asText() } shouldContainExactly listOf(f.partner.sub)
    }

    @Test
    fun `a second delivery changes nothing and asks identity no more`() {
        val f = Setup()
        openPage(f.partner, emptyList())
        val signup = knownSignup(f.firm)
        verified(f.firm, signup)
        verified(f.firm, signup)
        selfSignups.asked.count { it == signup } shouldBe 1
        countIn(f.firm, "lead") shouldBe 1
        countIn(f.firm, "client_portal_access") shouldBe 1
        notices(f.firm, "practice.lead.self_signup").size shouldBe 1
    }

    @Test
    fun `a closed page, a sign-up identity no longer has and one of another firm are refused and make nothing`() {
        val f = Setup()
        val closed = knownSignup(f.firm)
        verified(f.firm, closed)
        selfSignupRow(f.firm, closed)!!["status"] shouldBe "refused"
        selfSignups.asked.contains(closed) shouldBe false

        openPage(f.partner, emptyList())
        val gone = UUID.randomUUID()
        verified(f.firm, gone)
        selfSignupRow(f.firm, gone)!!["status"] shouldBe "refused"

        val elsewhere = knownSignup(newFirm())
        verified(f.firm, elsewhere)
        selfSignupRow(f.firm, elsewhere)!!["status"] shouldBe "refused"
        countIn(f.firm, "lead") shouldBe 0
        countIn(f.firm, "client_group") shouldBe 0
    }

    @Test
    fun `while identity cannot answer the event fails and nothing is recorded, the redelivery then joins`() {
        val f = Setup()
        openPage(f.partner, emptyList())
        val signup = knownSignup(f.firm)
        selfSignups.down = true
        try {
            shouldThrow<SelfSignupUnavailableException> { verified(f.firm, signup) }
        } finally {
            selfSignups.down = false
        }
        selfSignupRow(f.firm, signup) shouldBe null
        verified(f.firm, signup)
        selfSignupRow(f.firm, signup)!!["status"] shouldBe "joined"
        consentOf(f.firm, selfSignupRow(f.firm, signup)!!["contactId"] as String) shouldBe null
    }

    @Test
    fun `winning a public-page lead keeps the prospect it came with`() {
        val f = Setup()
        openPage(f.partner, emptyList())
        val signup = knownSignup(f.firm)
        verified(f.firm, signup)
        val row = selfSignupRow(f.firm, signup)!!
        val lead = get("leads/${row["leadId"]}", f.partner)
        val won = move("leads/${lead.id}", f.partner, lead.ifMatch(), "won")
        won.status shouldBe 200
        won.body!!["data"]["clientId"].asText() shouldBe row["clientId"]
        countIn(f.firm, "client_group") shouldBe 1
    }

    @Test
    fun `members cannot set what the server sets on a lead or a portal access`() {
        val f = Setup()
        val lead =
            create(
                "leads",
                f.partner,
                mapOf("name" to "Example Prospect", "kind" to "person", "origin" to mapOf("kind" to "public_page", "pageVersion" to 3)),
            )
        lead.status shouldBe 201
        lead.body!!["data"].has("origin") shouldBe false
    }

    private fun countIn(
        firm: String,
        table: String,
    ): Int =
        inFirm(firm) {
            jdbc
                .sql("select count(*) from $table where firm_id = ?")
                .param(UUID.fromString(firm))
                .query(Int::class.java)
                .single()
        }

    private fun consentOf(
        firm: String,
        contactId: String,
    ): String? =
        inFirm(firm) {
            jdbc
                .sql("select decision from contact_consent where contact_id = ?")
                .param(UUID.fromString(contactId))
                .query(String::class.java)
                .optional()
                .orElse(null)
        }

    /** Every practice event and notify command of [firm] (the search feed carries the name as label, as for every client). */
    private fun practiceOutbox(firm: String): List<String> =
        jdbc
            .sql("select payload::text from outbox_event where payload ->> 'firmId' = ? and subject not like 'search.%'")
            .param(firm)
            .query(String::class.java)
            .list()
}
