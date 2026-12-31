package bg.taxfiller.practice

import bg.taxfiller.practice.model.FirmLegalDetails
import bg.taxfiller.practice.model.ProposalKind
import bg.taxfiller.practice.repository.LegalDetailsStore
import bg.taxfiller.practice.service.ConsumerContractService
import bg.taxfiller.practice.service.ConsumerInformationService
import bg.taxfiller.practice.service.ConsumerShown
import bg.taxfiller.practice.service.ProposalSweepService
import bg.taxfiller.practice.service.RecordCore
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.context.annotation.Import
import org.springframework.http.MediaType
import org.springframework.test.web.servlet.post
import java.time.LocalDate
import java.util.UUID

/** AF32: with `firm.proposals` off (the default) sending freezes nothing, the sweep leaves the firm alone. */
@SpringBootTest(properties = [CONSUMERS_OFF, RELAY_OFF, "taxfiller.practice.flags.enabled=firm.practice", ESIGN_ON])
@AutoConfigureMockMvc
@Import(TestBeans::class)
class ProposalFlowOffTest : PracticeTestBase() {
    @Autowired lateinit var sweep: ProposalSweepService

    @Autowired lateinit var core: RecordCore

    @Autowired lateinit var information: ConsumerInformationService

    @Autowired lateinit var contracts: ConsumerContractService

    @Autowired lateinit var legalDetails: LegalDetailsStore

    @Test
    fun `nothing of the flow is on`() {
        val firm = newFirm()
        val partner = partner(firm)
        val client = newClient(partner)
        val entity = entityOf(partner, client.id)
        val signer = contactOf(partner, client.id)
        service(partner, "vat_monthly")
        val draft =
            create(
                "proposals",
                partner,
                mapOf(
                    "clientId" to client.id,
                    "entityId" to entity.id,
                    "recipientId" to signer.id,
                    "title" to "Example",
                    // test-quality: allow-clock the service checks these dates against the real day
                    "validUntil" to LocalDate.now().minusDays(5).toString(),
                    "lines" to listOf(mapOf("serviceKey" to "vat_monthly", "fee" to fee("10.00"))),
                ),
            )
        send(draft.id, partner, draft.ifMatch()).status shouldBe 200
        val sent = get("proposals/${draft.id}", partner)
        sent.body!!["data"].has("contentHash") shouldBe false
        sweep.runOn(LocalDate.now()) // test-quality: allow-clock the service checks these dates against the real day
        get("proposals/${draft.id}", partner).body!!["status"]["key"].asText() shouldBe "sent"
        inFirm(partner.firm) {
            jdbc
                .sql(
                    "select count(*) from proposal_reminder where proposal_id = ?",
                ).param(UUID.fromString(draft.id))
                .query(Int::class.java)
                .single()
        } shouldBe 0
    }

    @Test
    fun `a private person's contract made while the flag was on is still withdrawn from (V44)`() {
        val firm = newFirm()
        val partner = partner(firm)
        val client = create("clients", partner, mapOf("name" to "Example Person", "kind" to "person"))
        val entity = entityOf(partner, client.id)
        val signer = contactOf(partner, client.id)
        val access = create("portal-access", partner, mapOf("clientId" to client.id, "contactId" to signer.id, "rights" to listOf("sign")))
        val account = someone()
        joinPortal(access, partner, account).status shouldBe 200
        service(partner, "vat_monthly")
        val draft =
            create(
                "proposals",
                partner,
                mapOf(
                    "clientId" to client.id,
                    "entityId" to entity.id,
                    "recipientId" to signer.id,
                    "title" to "Example",
                    "lines" to listOf(mapOf("serviceKey" to "vat_monthly", "fee" to fee("10.00"))),
                ),
            )
        // off, nothing of a consumer's contract is made, so the firm's details are not asked for
        send(draft.id, partner, draft.ifMatch()).status shouldBe 200
        concludeAsWhenOn(firm, draft.id)

        val token = tokens.member(account, firm, listOf("contact"))
        val answer =
            read(
                mvc
                    .post("/v1/portal/proposals/${draft.id}/withdrawal") {
                        header("Authorization", "Bearer $token")
                        contentType = MediaType.APPLICATION_JSON
                        content = """{"statementVersion":"2026-12","consumerName":"Example Person"}"""
                    }.andReturn()
                    .response,
            )
        answer.status shouldBe 200
        answer.body!!["contract"]["withdrawal"]["settled"].asBoolean() shouldBe true
    }

    /** What sending and accepting leave behind while `firm.proposals` is on. */
    private fun concludeAsWhenOn(
        firm: String,
        proposalId: String,
    ) = inFirm(firm) {
        val firmId = UUID.fromString(firm)
        val now = core.clock.instant()
        val details = FirmLegalDetails("Example Ledger OOD", "Town", "Street", "0", "office@example.test", "Register 0", false, null)
        legalDetails.save(firmId, details, 0, now, "test")
        val row = core.store.reader.find(ProposalKind.table, firmId, UUID.fromString(proposalId))!!
        val proposal = core.store.rows.toModel(row)
        val data = proposal.data.deepCopy()
        information.freeze(proposal, data, now)
        val sent = proposal.copy(data = data)
        core.store.writer.update(ProposalKind.table, core.store.rows.toRow(sent))
        contracts.conclude(sent, ConsumerShown(information.of(sent)!!, null), now)
    }
}
