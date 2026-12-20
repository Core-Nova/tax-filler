package bg.taxfiller.practice

import bg.taxfiller.messaging.PracticeEvents
import bg.taxfiller.practice.service.ProposalSweepService
import io.kotest.matchers.collections.shouldContainExactly
import io.kotest.matchers.shouldBe
import io.kotest.matchers.string.shouldMatch
import io.kotest.matchers.string.shouldNotContain
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.http.MediaType
import org.springframework.test.web.servlet.get
import org.springframework.test.web.servlet.post
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import java.time.temporal.ChronoUnit
import java.util.UUID

/**
 * AF32 (flag `firm.proposals`, on here): the letter frozen with its hash when sent, the portal contact's view, online
 * acceptance and decline, the expiry, the reminders until signed and the yearly renewal draft with a fee change.
 * Made-up names and random ids only.
 */
class ProposalFlowTest : PracticeTestBase() {
    @Autowired lateinit var sweep: ProposalSweepService

    /** Validity is checked against the service clock (UTC), not the host zone: a day before it lapses in both zones. */
    @Autowired lateinit var clock: java.time.Clock

    private val sofia = ZoneId.of("Europe/Sofia")

    private inner class Setup {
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
            create("assignments", partner, mapOf("clientId" to client.id, "leadId" to lead.sub)).status shouldBe 201
            val access = create("portal-access", lead, mapOf("clientId" to client.id, "contactId" to signer.id, "rights" to listOf("sign")))
            joinPortal(access, lead, account).status shouldBe 200
            contactToken = tokens.member(account, firm, listOf("contact"))
        }

        fun draft(extra: Map<String, Any?> = emptyMap()): Answer =
            create(
                "proposals",
                lead,
                mapOf(
                    "clientId" to client.id,
                    "entityId" to entity.id,
                    "recipientId" to signer.id,
                    "title" to "Bookkeeping and VAT",
                    // test-quality: allow-clock the service checks these dates against the real day
                    "validUntil" to LocalDate.now().plusDays(30).toString(),
                    "lines" to
                        listOf(
                            mapOf("serviceKey" to "vat_monthly", "from" to "2027-02-01", "fee" to fee("150.00")),
                            mapOf("serviceKey" to "annual_accounts", "from" to "2027-02-01", "to" to "2027-12-31", "fee" to fee("600.50")),
                        ),
                ) + extra,
            ).also { it.status shouldBe 201 }

        fun sent(extra: Map<String, Any?> = emptyMap()): Answer {
            val d = draft(extra)
            send(d.id, lead, d.ifMatch()).status shouldBe 200
            return get("proposals/${d.id}", lead)
        }

        fun backdate(
            proposalId: String,
            days: Long,
        ) = inFirm(firm) {
            jdbc
                .sql("update proposal set data = jsonb_set(data, '{sentAt}', to_jsonb(?::text)) where id = ?")
                // test-quality: allow-clock the sweep ages the proposal by the real time
                .params(Instant.now().minus(days, ChronoUnit.DAYS).toString(), UUID.fromString(proposalId))
                .update()
        }

        fun notices(
            key: String,
            proposalId: String,
        ) = jdbc
            .sql(
                "select payload::text from outbox_event where subject = 'notify.requested' and payload ->> 'eventKey' = ? " +
                    "and payload -> 'refs' ->> 'proposalId' = ? order by created_at, id",
            ).params(key, proposalId)
            .query(String::class.java)
            .list()
            .map { json.readTree(it) }
    }

    private fun portal(
        path: String,
        token: String,
        body: Map<String, Any?>? = null,
    ): Answer =
        read(
            if (body == null) {
                mvc.get("/v1/portal/$path") { header("Authorization", "Bearer $token") }.andReturn().response
            } else {
                mvc
                    .post("/v1/portal/$path") {
                        header("Authorization", "Bearer $token")
                        contentType = MediaType.APPLICATION_JSON
                        content = json.writeValueAsString(body)
                    }.andReturn()
                    .response
            },
        )

    private fun accept(
        s: Setup,
        id: String,
        hash: String,
        name: String = "Example Signer",
        consent: Boolean = true,
    ) = portal(
        "proposals/$id/accept",
        s.contactToken,
        mapOf(
            "consent" to consent,
            "signerName" to name,
            "contentHash" to hash,
            "ipHash" to "a".repeat(64),
        ),
    )

    @Test
    fun `sending freezes the letter and its hash, the client reads it and accepting once makes each downstream thing once`() {
        val s = Setup()
        val proposal = s.sent(mapOf("letter" to "Example letter text"))
        val hash = proposal.body!!["data"]["contentHash"].asText()
        hash shouldMatch Regex("^[0-9a-f]{64}$")
        proposal.body!!["data"]["letter"].asText() shouldBe "Example letter text"
        val listed = portal("clients/${s.client.id}/proposals", s.contactToken)
        listed.body!!["items"].size() shouldBe 1

        val read = portal("proposals/${proposal.id}", s.contactToken)
        read.status shouldBe 200
        read.body!!["status"].asText() shouldBe "viewed"
        read.body!!["open"].asBoolean() shouldBe true
        read.body!!["total"]["amount"].asText() shouldBe "750.50"
        get("proposals/${proposal.id}", s.lead).body!!["data"].has("viewedAt") shouldBe true

        accept(s, proposal.id, "f".repeat(64)).code shouldBe "content_changed"
        accept(s, proposal.id, hash, consent = false).body!!["errors"][0]["field"].asText() shouldBe "consent"
        accept(s, proposal.id, hash, name = "X").body!!["errors"][0]["field"].asText() shouldBe "signerName"

        val signed = accept(s, proposal.id, hash)
        signed.status shouldBe 200
        signed.body!!["status"].asText() shouldBe "signed"
        signed.body!!["signerName"].asText() shouldBe "Example Signer"
        accept(s, proposal.id, hash).body!!["status"].asText() shouldBe "signed"

        val made = get("engagements?client=${s.client.id}", s.lead).body!!["items"]
        made.size() shouldBe 2
        made.map { it["data"]["to"]?.asText() }.toSet() shouldBe setOf(null, "2027-12-31")
        outboxWhere(PracticeEvents.PROPOSAL_SIGNED, "proposalId", proposal.id).size shouldBe 1
        get("clients/${s.client.id}", s.lead).body!!["status"]["key"].asText() shouldBe "client"
        inFirm(s.firm) {
            jdbc
                .sql("select signer_name || '|' || content_hash || '|' || consent from proposal_acceptance where proposal_id = ?")
                .param(UUID.fromString(proposal.id))
                .query(String::class.java)
                .single()
        } shouldBe "Example Signer|$hash|true"
        outboxWhere(PracticeEvents.PROPOSAL_SIGNED, "proposalId", proposal.id)[0].toString() shouldNotContain "Example Signer"
        portal("proposals/${proposal.id}/decline", s.contactToken, mapOf("reason" to "late")).status shouldBe 409
    }

    @Test
    fun `declining needs a reason, keeps it on the proposal and ends the offer`() {
        val s = Setup()
        val proposal = s.sent()
        portal("proposals/${proposal.id}/decline", s.contactToken, mapOf("reason" to " ")).body!!["errors"][0]["field"].asText() shouldBe
            "reason"
        val declined = portal("proposals/${proposal.id}/decline", s.contactToken, mapOf("reason" to "Too expensive"))
        declined.body!!["status"].asText() shouldBe "declined"
        declined.body!!["declineReason"].asText() shouldBe "Too expensive"
        accept(s, proposal.id, proposal.body!!["data"]["contentHash"].asText()).code shouldBe "transition_not_allowed"
        get("engagements?client=${s.client.id}", s.lead).body!!["items"].size() shouldBe 0
        outboxWhere(PracticeEvents.PROPOSAL_SIGNED, "proposalId", proposal.id).size shouldBe 0
    }

    @Test
    fun `a lapsed validity refuses the acceptance and the sweep expires the proposal`() {
        val s = Setup()
        val yesterday = LocalDate.now(clock).minusDays(1)
        val past = draft(s, yesterday)
        past.body!!["errors"][0]["code"].asText() shouldBe "in_past"
        val proposal = s.sent()
        inFirm(s.firm) {
            jdbc
                .sql("update proposal set data = jsonb_set(data, '{validUntil}', to_jsonb(?::text)) where id = ?")
                .params(yesterday.toString(), UUID.fromString(proposal.id))
                .update()
        }
        accept(s, proposal.id, proposal.body!!["data"]["contentHash"].asText()).code shouldBe "proposal_expired"
        sweep.runOn(LocalDate.now(sofia))
        val expired = get("proposals/${proposal.id}", s.lead)
        expired.body!!["status"]["key"].asText() shouldBe "expired"
        s.notices("practice.proposal.expired", proposal.id).single()["recipientIds"].map { it.asText() } shouldContainExactly
            listOf(s.lead.sub)
        s.notices("practice.proposal.expired", proposal.id).single()["recipientAudience"].asText() shouldBe "member"
        portal("proposals/${proposal.id}", s.contactToken).body!!["open"].asBoolean() shouldBe false
        move("proposals/${proposal.id}", s.lead, expired.ifMatch(), "draft").status shouldBe 200
    }

    private fun draft(
        s: Setup,
        validUntil: LocalDate,
    ): Answer {
        val d = s.draft(mapOf("validUntil" to validUntil.toString()))
        return send(d.id, s.lead, d.ifMatch())
    }

    @Test
    fun `reminders go out on day 3, day 7 and then weekly, once each, up to the maximum, and stop when signed`() {
        val s = Setup()
        val proposal = s.sent()
        val today = LocalDate.now(sofia)
        sweep.runOn(today)
        s.notices("practice.proposal.reminder", proposal.id).size shouldBe 0
        val schedule = listOf(3L to 1, 6L to 1, 7L to 2, 13L to 2, 14L to 3, 21L to 4, 28L to 5, 35L to 6, 42L to 6, 70L to 6)
        schedule.forEach { (days, expected) ->
            s.backdate(proposal.id, days)
            sweep.runOn(today)
            sweep.runOn(today)
            s.notices("practice.proposal.reminder", proposal.id).size shouldBe expected
        }
        val first = s.notices("practice.proposal.reminder", proposal.id)[0]
        first["recipientIds"].map { it.asText() } shouldContainExactly listOf(s.account)
        first["recipientAudience"].asText() shouldBe "contact"
        first.toString() shouldNotContain "Bookkeeping"
        val other = s.sent()
        s.backdate(other.id, 7)
        accept(s, other.id, other.body!!["data"]["contentHash"].asText()).status shouldBe 200
        sweep.runOn(today)
        s.notices("practice.proposal.reminder", other.id).size shouldBe 0
    }

    @Test
    fun `an engagement whose term ends soon gets one renewal draft with the fee change, decimals exact`() {
        val s = Setup()
        val today = LocalDate.now(sofia)
        val term = today.plusDays(20)
        val engagement =
            create(
                "engagements",
                s.lead,
                mapOf(
                    "clientId" to s.client.id,
                    "entityId" to s.entity.id,
                    "serviceKey" to "vat_monthly",
                    "from" to "2026-01-01",
                    "to" to term.toString(),
                    "fee" to fee("150.00"),
                ),
            )
        engagement.status shouldBe 201
        val bgn =
            create(
                "engagements",
                s.lead,
                mapOf(
                    "clientId" to s.client.id,
                    "entityId" to s.entity.id,
                    "serviceKey" to "annual_accounts",
                    "from" to "2025-06-01",
                    "to" to term.toString(),
                    "fee" to fee("100.00", "BGN"),
                ),
            )
        bgn.status shouldBe 201
        sweep.runOn(today)
        sweep.runOn(today)
        val drafts = get("proposals?client=${s.client.id}&status=draft", s.lead).body!!["items"]
        drafts.size() shouldBe 1
        val draft = drafts[0]
        draft["data"]["kind"].asText() shouldBe "renewal"
        draft["data"]["lines"].size() shouldBe 1
        draft["data"]["lines"][0]["engagementId"].asText() shouldBe engagement.id
        draft["data"]["lines"][0]["from"].asText() shouldBe term.plusDays(1).toString()
        draft["data"]["lines"][0]["fee"]["amount"].asText() shouldBe "150.00"
        draft["data"]["lines"][0]["previousFee"]["amount"].asText() shouldBe "150.00"
        s.notices("practice.proposal.renewal_ready", draft["id"].asText()).single()["recipientIds"].map { it.asText() } shouldContainExactly
            listOf(s.lead.sub)
        s.notices("practice.proposal.renewal_ready", draft["id"].asText()).single()["recipientAudience"].asText() shouldBe "member"

        val changed =
            read(
                mvc
                    .post("/v1/proposals/${draft["id"].asText()}/fee-change") {
                        header("Authorization", "Bearer ${s.lead.token}")
                        header("If-Match", "\"${draft["version"].asInt()}\"")
                        contentType = MediaType.APPLICATION_JSON
                        content = """{"percent":"3.5"}"""
                    }.andReturn()
                    .response,
            )
        changed.status shouldBe 200
        changed.body!!["data"]["lines"][0]["fee"]["amount"].asText() shouldBe "155.25"
        changed.body!!["data"]["lines"][0]["previousFee"]["amount"].asText() shouldBe "150.00"
        changed.body!!["data"]["total"]["amount"].asText() shouldBe "155.25"
    }
}
