package bg.taxfiller.practice

import io.kotest.matchers.collections.shouldContainExactly
import io.kotest.matchers.shouldBe
import io.kotest.matchers.string.shouldNotContain
import org.junit.jupiter.api.Test
import org.springframework.http.MediaType
import org.springframework.test.web.servlet.get
import org.springframework.test.web.servlet.patch
import org.springframework.test.web.servlet.post
import java.util.UUID

/**
 * AF36 (flag `firm.proposals`): the fee-change letter. Drafted by the percent change on a renewal draft, sent and
 * locked with the proposal, read by the client in the portal, the notification names ids only. Dates are far in the
 * future (or long past for the notice rule), so no test reads the clock. Made-up names and random ids only.
 */
class FeeLetterTest : PracticeTestBase() {
    private inner class Setup(
        restricted: Boolean = false,
    ) {
        val firm = newFirm()
        val partner = partner(firm)
        val lead = accountant(firm)
        val client = newClient(partner)
        val entity = entityOf(partner, client.id)
        val signer = contactOf(partner, client.id)
        val account = someone()
        val contactToken: String

        init {
            service(partner, "vat_monthly")
            service(partner, "annual_accounts", "yearly")
            create("assignments", partner, mapOf("clientId" to client.id, "leadId" to lead.sub, "restricted" to restricted)).status shouldBe
                201
            val access = create("portal-access", lead, mapOf("clientId" to client.id, "contactId" to signer.id, "rights" to listOf("sign")))
            joinPortal(access, lead, account).status shouldBe 200
            contactToken = tokens.member(account, firm, listOf("contact"))
        }

        private fun line(
            service: String,
            from: String,
            previous: String,
            currency: String = "EUR",
        ) = mapOf(
            "serviceKey" to service,
            "from" to from,
            "to" to from.take(4) + "-12-31",
            "fee" to fee(previous, currency),
            "previousFee" to fee(previous, currency),
        )

        fun renewal(vararg lines: Map<String, Any?>): Answer =
            create(
                "proposals",
                lead,
                mapOf(
                    "clientId" to client.id,
                    "entityId" to entity.id,
                    "recipientId" to signer.id,
                    "title" to "Yearly renewal",
                    "kind" to "renewal",
                    "lines" to lines.toList(),
                ),
            ).also { it.status shouldBe 201 }

        fun twoYears(): Answer = renewal(line("vat_monthly", "2040-01-01", "150.00"), line("annual_accounts", "2041-01-01", "600.50"))

        fun change(
            proposalId: String,
            percent: String,
            who: Member = lead,
        ): Answer {
            val current = get("proposals/$proposalId", who)
            return read(
                mvc
                    .post("/v1/proposals/$proposalId/fee-change") {
                        header("Authorization", "Bearer ${who.token}")
                        header("If-Match", current.etag ?: "\"0\"")
                        contentType = MediaType.APPLICATION_JSON
                        content = """{"percent":"$percent"}"""
                    }.andReturn()
                    .response,
            )
        }

        fun sendNow(proposalId: String): Answer = send(proposalId, lead, get("proposals/$proposalId", lead).etag)

        fun notices(proposalId: String) =
            jdbc
                .sql(
                    "select payload::text from outbox_event where subject = 'notify.requested' " +
                        "and payload ->> 'eventKey' = 'practice.proposal.fee_letter' and payload -> 'refs' ->> 'proposalId' = ?",
                ).param(proposalId)
                .query(String::class.java)
                .list()
                .map { json.readTree(it) }

        fun letterRows(proposalId: String): Int =
            inFirm(firm) {
                jdbc
                    .sql("select count(*) from proposal_fee_letter where proposal_id = ?")
                    .param(UUID.fromString(proposalId))
                    .query(Int::class.java)
                    .single()
            }
    }

    private fun portal(
        path: String,
        token: String,
    ): Answer = read(mvc.get("/v1/portal/$path") { header("Authorization", "Bearer $token") }.andReturn().response)

    @Test
    fun `a percent change over several engagements and years drafts one letter with a line each, rounded as the change rounds`() {
        val s = Setup()
        val draft = s.twoYears()
        s.change(draft.id, "3.5").status shouldBe 200

        val letter = get("proposals/${draft.id}/fee-letter", s.lead)
        letter.status shouldBe 200
        val body = letter.body!!
        body["status"].asText() shouldBe "draft"
        body["clientId"].asText() shouldBe s.client.id
        body["lines"].map { it["serviceKey"].asText() } shouldContainExactly listOf("vat_monthly", "annual_accounts")
        body["lines"].map { it["periodFrom"].asText() } shouldContainExactly listOf("2040-01-01", "2041-01-01")
        body["lines"].map { it["effectiveFrom"].asText() } shouldContainExactly listOf("2040-01-01", "2041-01-01")
        body["lines"].map { it["previousFee"]["amount"].asText() } shouldContainExactly listOf("150.00", "600.50")
        body["lines"].map { it["newFee"]["amount"].asText() } shouldContainExactly listOf("155.25", "621.52")
        body["lines"].forEach { it["entityId"].asText() shouldBe s.entity.id }
        // the currency is the one the proposal line carries, which the engagement rule fixed from the line's year
        body["lines"].map { it["newFee"]["currency"].asText() } shouldContainExactly listOf("EUR", "EUR")
        get("proposals/${draft.id}", s.lead).body!!["data"]["lines"][1]["fee"]["amount"].asText() shouldBe "621.52"
    }

    @Test
    fun `a change dated inside the notice period is refused and changes nothing`() {
        val s = Setup()
        val draft =
            s.renewal(
                mapOf(
                    "serviceKey" to "vat_monthly",
                    "from" to "2020-01-01",
                    "fee" to fee("150.00", "BGN"),
                    "previousFee" to fee("150.00", "BGN"),
                ),
            )
        val refused = s.change(draft.id, "5")
        refused.status shouldBe 400
        refused.code shouldBe "validation_failed"
        refused.body!!["errors"][0]["field"].asText() shouldBe "lines[0].from"
        refused.body!!["errors"][0]["code"].asText() shouldBe "notice_period"
        get("proposals/${draft.id}", s.lead).body!!["data"]["lines"][0]["fee"]["amount"].asText() shouldBe "150.00"
        s.letterRows(draft.id) shouldBe 0
        get("proposals/${draft.id}/fee-letter", s.lead).status shouldBe 404
    }

    @Test
    fun `applying the same change again rewrites the one draft letter and a zero change leaves none`() {
        val s = Setup()
        val draft = s.twoYears()
        s.change(draft.id, "3.5").status shouldBe 200
        val first = get("proposals/${draft.id}/fee-letter", s.lead).body!!
        s.change(draft.id, "3.5").status shouldBe 200
        val again = get("proposals/${draft.id}/fee-letter", s.lead).body!!
        again["id"].asText() shouldBe first["id"].asText()
        again["lines"] shouldBe first["lines"]
        s.letterRows(draft.id) shouldBe 1
        s.change(draft.id, "10").status shouldBe 200
        get("proposals/${draft.id}/fee-letter", s.lead).body!!["lines"][0]["newFee"]["amount"].asText() shouldBe "165.00"
        s.letterRows(draft.id) shouldBe 1
        s.change(draft.id, "0").status shouldBe 200
        get("proposals/${draft.id}/fee-letter", s.lead).status shouldBe 404
        s.letterRows(draft.id) shouldBe 0
    }

    @Test
    fun `sending locks the letter, tells the portal contacts with ids only and the client reads it`() {
        val s = Setup()
        val draft = s.twoYears()
        s.change(draft.id, "3.5").status shouldBe 200
        portal("proposals/${draft.id}/fee-letter", s.contactToken).status shouldBe 404
        portal("clients/${s.client.id}/fee-letters", s.contactToken).body!!["items"].size() shouldBe 0
        s.notices(draft.id).size shouldBe 0

        s.sendNow(draft.id).status shouldBe 200
        val notices = s.notices(draft.id)
        notices.size shouldBe 1
        notices[0]["recipientIds"].map { it.asText() } shouldContainExactly listOf(s.account)
        notices[0]["recipientAudience"].asText() shouldBe "contact"
        notices[0]["refs"]
            .fieldNames()
            .asSequence()
            .toList()
            .sorted() shouldContainExactly listOf("clientId", "letterId", "proposalId")
        listOf("Yearly", "155.25", "621.52", "vat_monthly", "Example").forEach { notices[0].toString() shouldNotContain it }

        val firmView = get("proposals/${draft.id}/fee-letter", s.lead).body!!
        firmView["status"].asText() shouldBe "sent"
        notices[0]["refs"]["letterId"].asText() shouldBe firmView["id"].asText()
        val read = portal("proposals/${draft.id}/fee-letter", s.contactToken)
        read.status shouldBe 200
        read.body!!["lines"][1]["newFee"]["amount"].asText() shouldBe "621.52"
        read.body!!["lines"][1]["effectiveFrom"].asText() shouldBe "2041-01-01"
        portal("clients/${s.client.id}/fee-letters", s.contactToken).body!!["items"].map { it["id"].asText() } shouldContainExactly
            listOf(firmView["id"].asText())

        // read-only: the change no longer applies to a sent proposal, there is no route to write the letter
        s.change(draft.id, "50").status shouldBe 409
        get("proposals/${draft.id}/fee-letter", s.lead).body!!["lines"] shouldBe firmView["lines"]
        mvc
            .patch("/v1/proposals/${draft.id}/fee-letter") {
                header("Authorization", "Bearer ${s.lead.token}")
                contentType = MediaType.APPLICATION_JSON
                content = "{}"
            }.andReturn()
            .response.status shouldBe 405
        s.letterRows(draft.id) shouldBe 1
        s.notices(draft.id).size shouldBe 1
    }

    @Test
    fun `a proposal sent without a changed fee has no letter and tells nobody`() {
        val s = Setup()
        val draft = s.twoYears()
        s.sendNow(draft.id).status shouldBe 200
        s.notices(draft.id).size shouldBe 0
        get("proposals/${draft.id}/fee-letter", s.lead).status shouldBe 404
    }

    @Test
    fun `a restricted client stays hidden from a member without access`() {
        val s = Setup(restricted = true)
        val outsider = accountant(s.firm)
        val draft = s.twoYears()
        s.change(draft.id, "3.5").status shouldBe 200
        get("proposals/${draft.id}/fee-letter", s.lead).status shouldBe 200
        get("proposals/${draft.id}/fee-letter", s.partner).status shouldBe 200
        get("proposals/${draft.id}/fee-letter", outsider).status shouldBe 404
        s.change(draft.id, "50", outsider).status shouldBe 404
        get("proposals/${draft.id}", s.lead).body!!["data"]["lines"][0]["fee"]["amount"].asText() shouldBe "155.25"
    }

    @Test
    fun `another firm never reads the letter`() {
        val s = Setup()
        val draft = s.twoYears()
        s.change(draft.id, "3.5").status shouldBe 200
        val stranger = partner(newFirm())
        get("proposals/${draft.id}/fee-letter", stranger).status shouldBe 404
    }
}
