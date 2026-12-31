package bg.taxfiller.practice

import bg.taxfiller.messaging.AmlFileEvent
import bg.taxfiller.messaging.ComplianceEvents
import bg.taxfiller.messaging.Event
import bg.taxfiller.messaging.PracticeEvents
import bg.taxfiller.practice.event.ComplianceEventsListener
import bg.taxfiller.practice.service.WaitingWork
import com.fasterxml.jackson.databind.JsonNode
import io.kotest.matchers.collections.shouldContainExactly
import io.kotest.matchers.shouldBe
import io.kotest.matchers.string.shouldNotContain
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.http.MediaType
import org.springframework.test.web.servlet.get
import org.springframework.test.web.servlet.post
import org.springframework.test.web.servlet.put
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import java.util.UUID

/**
 * AX09, V47: with `firm.aml_required` on, no proposal is sent and no work starts for a client group unless
 * compliance-service's last word is an approved AML file; what waited starts when it is cleared. Made-up names, random ids.
 */
@SpringBootTest(
    properties = [CONSUMERS_OFF, RELAY_OFF, "taxfiller.practice.flags.enabled=firm.practice,firm.aml_required,firm.proposals", ESIGN_ON],
)
class AmlGateTest : PracticeTestBase() {
    @Autowired lateinit var compliance: ComplianceEventsListener

    @Autowired lateinit var work: WaitingWork

    private inner class Case(
        kind: String = "family",
    ) {
        val firm = newFirm()
        val partner = partner(firm)
        val account = someone()
        val clientId = create("clients", partner, mapOf("name" to "Example Client", "kind" to kind)).id
        val entity = entityOf(partner, clientId)
        val signer = contactOf(partner, clientId)
        val token = tokens.member(account, firm, listOf("contact"))
        val proposalId: String

        init {
            service(partner, "vat_monthly")
            val access = mapOf("clientId" to clientId, "contactId" to signer.id, "rights" to listOf("sign"))
            joinPortal(create("portal-access", partner, access), partner, account).status shouldBe 200
            val body =
                mapOf(
                    "clientId" to clientId,
                    "entityId" to entity.id,
                    "recipientId" to signer.id,
                    "title" to "Example proposal",
                    "lines" to listOf(mapOf("serviceKey" to "vat_monthly", "from" to "2026-03-01", "fee" to fee("150.00"))),
                )
            proposalId = create("proposals", partner, body).also { it.status shouldBe 201 }.id
        }

        fun send(): Answer = send(proposalId, partner, get("proposals/$proposalId", partner).ifMatch())

        fun engage(): Answer =
            create(
                "engagements",
                partner,
                mapOf("entityId" to entity.id, "serviceKey" to "vat_monthly", "from" to "2026-03-01", "fee" to fee("150.00")),
            )

        fun portal(path: String = ""): Answer =
            read(
                mvc
                    .get("/v1/portal/proposals/$proposalId$path") { header("Authorization", "Bearer $token") }
                    .andReturn()
                    .response,
            )

        fun post(
            path: String,
            body: Map<String, Any?>,
        ): Answer =
            read(
                mvc
                    .post("/v1/portal/proposals/$proposalId/$path") {
                        header("Authorization", "Bearer $token")
                        contentType = MediaType.APPLICATION_JSON
                        content = json.writeValueAsString(body)
                    }.andReturn()
                    .response,
            )

        fun accept(): Answer {
            val seen = portal().body!!
            val base = mapOf("consent" to true, "signerName" to "Example Person", "contentHash" to seen["contentHash"].asText())
            val consumer = seen["consumer"] ?: return post("accept", base)
            val shown = mapOf("textVersion" to consumer["expressRequest"]["version"].asText())
            val early = mapOf("expressRequest" to shown, "withdrawalAcknowledgement" to shown)
            return post("accept", base + early + mapOf("consumerInformationHash" to consumer["informationHash"].asText()))
        }

        fun approved(at: Instant = FIXED_INSTANT) = compliance.onAmlApproved(event(ComplianceEvents.AML_APPROVED, "low", at))

        fun ended(at: Instant = FIXED_INSTANT.plusSeconds(60)) =
            compliance.onAmlClearanceEnded(event(ComplianceEvents.AML_CLEARANCE_ENDED, null, at))

        private fun event(
            subject: String,
            rating: String?,
            at: Instant,
        ): Event {
            val id = UUID.randomUUID()
            val payload = AmlFileEvent(id, at, UUID.fromString(firm), null, UUID.randomUUID(), UUID.fromString(clientId), rating)
            return Event(subject, json.writeValueAsBytes(payload), id.toString(), 1)
        }

        fun status(): String = get("clients/$clientId", partner).body!!["status"]["key"].asText()

        fun engagements() = get("engagements?client=$clientId", partner).body!!["items"]

        fun signedEvents() = outboxEvents(PracticeEvents.PROPOSAL_SIGNED, clientId).size

        /** Every command to notify somebody about this client group. */
        fun told(): List<JsonNode> =
            jdbc
                .sql(
                    "select payload::text from outbox_event where subject = 'notify.requested' and payload -> 'refs' ->> 'clientId' = ? " +
                        "order by created_at, id",
                ).param(clientId)
                .query(String::class.java)
                .list()
                .map { json.readTree(it) }

        fun details() =
            read(
                mvc
                    .put("/v1/firm-legal-details") {
                        header("Authorization", "Bearer ${partner.token}")
                        contentType = MediaType.APPLICATION_JSON
                        content =
                            """{"name":"Example Ledger OOD","seat":"Town","address":"Street 1","phone":"000","email":"office@example.test",
                            "registerEntry":"Register 0","vatRegistered":false}"""
                    }.andReturn()
                    .response,
            ).status shouldBe 200
    }

    @Test
    fun `nothing is sent and no engagement is made without an approved file, and nobody but the member hears why`() {
        val c = Case()
        c.send().run {
            status shouldBe 409
            code shouldBe "clearance_required"
        }
        c.engage().code shouldBe "clearance_required"
        c.engagements().size() shouldBe 0
        c.told().size shouldBe 0
        c.portal().status shouldBe 404
        c.approved()
        c.status() shouldBe "prospect"
        c.send().status shouldBe 200
        c.engage().status shouldBe 201
        c.status() shouldBe "client"
        inFirm(newFirm()) { jdbc.sql("select count(*) from client_aml_gate").query(Int::class.java).single() } shouldBe 0
    }

    @Test
    fun `a rejected re-review stops new engagements whatever was approved before, in any order of the events`() {
        val c = Case()
        c.approved()
        c.engage().status shouldBe 201
        c.ended()
        c.engage().code shouldBe "clearance_required"
        c.send().code shouldBe "clearance_required"
        c.approved()
        c.engage().code shouldBe "clearance_required"
        c.engagements().size() shouldBe 1
        c.approved(FIXED_INSTANT.plusSeconds(120))
        c.engage().status shouldBe 201
        c.ended()
        c.engage().status shouldBe 201
    }

    @Test
    fun `a proposal signed after the clearance ended waits, and starts once when it is cleared again`() {
        val c = Case()
        c.approved()
        c.send().status shouldBe 200
        c.ended()
        val accepted = c.accept()
        accepted.status shouldBe 200
        accepted.body!!["status"].asText() shouldBe "signed"
        c.engagements().size() shouldBe 0
        c.signedEvents() shouldBe 0
        c.status() shouldBe "prospect"
        work.runOnce()
        c.engagements().size() shouldBe 0
        val held = c.told().single { it["eventKey"].asText() == "practice.proposal.start_held" }
        held["recipientAudience"].asText() shouldBe "member"
        held["recipientIds"].map { it.asText() } shouldContainExactly listOf(c.partner.sub)

        c.approved(FIXED_INSTANT.plusSeconds(120))
        c.status() shouldBe "client"
        val made = c.engagements().single()
        // test-quality: allow-clock no work starts before the clearance, which is today
        made["data"]["from"].asText() shouldBe LocalDate.now(ZoneId.of("Europe/Sofia")).toString()
        c.signedEvents() shouldBe 1
        c.approved(FIXED_INSTANT.plusSeconds(180))
        work.runOnce()
        c.engagements().size() shouldBe 1
        outboxEvents(PracticeEvents.CLIENT_STATUS_CHANGED, c.clientId).size shouldBe 1
    }

    @Test
    fun `a private person's early start waits too, and nothing the person reads or gets shows it`() {
        val c = Case("person")
        c.details()
        c.approved()
        c.send().status shouldBe 200
        c.ended()
        val shown = c.accept().body!!
        shown["consumer"]["contract"]["started"].asBoolean() shouldBe true
        c.engagements().size() shouldBe 0
        get("proposals/${c.proposalId}/consumer-contract", c.partner).body!!["contract"]["started"].asBoolean() shouldBe false
        val toHer = c.told().filter { it["recipientAudience"].asText() == "contact" }.map { it["eventKey"].asText() }
        toHer shouldContainExactly listOf("practice.proposal.contract_confirmed")
        listOf(shown.toString(), c.portal("/contract").body!!.toString()).forEach {
            listOf("clearance", "aml", "held").forEach { word -> it.lowercase() shouldNotContain word }
        }

        c.approved(FIXED_INSTANT.plusSeconds(120))
        c.engagements().size() shouldBe 1
        c.signedEvents() shouldBe 1
    }

    @Test
    fun `nothing is owed for work that was held, and a contract withdrawn from does not start later`() {
        val c = Case("person")
        c.details()
        c.approved()
        c.send()
        c.ended()
        c.accept().status shouldBe 200
        val received = c.post("withdrawal", mapOf("statementVersion" to "2026-12", "consumerName" to "Example Person"))
        received.body!!["contract"]["withdrawal"]["payable"]["amount"].asText() shouldBe "0.00"
        c.approved(FIXED_INSTANT.plusSeconds(120))
        c.engagements().size() shouldBe 0
        c.signedEvents() shouldBe 0
    }
}
