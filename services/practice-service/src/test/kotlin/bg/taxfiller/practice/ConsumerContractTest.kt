package bg.taxfiller.practice

import bg.taxfiller.messaging.PracticeEvents
import bg.taxfiller.practice.service.WaitingWork
import com.fasterxml.jackson.databind.JsonNode
import io.kotest.assertions.throwables.shouldThrow
import io.kotest.matchers.collections.shouldContainExactly
import io.kotest.matchers.ints.shouldBeGreaterThan
import io.kotest.matchers.shouldBe
import io.kotest.matchers.string.shouldContain
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.dao.DataAccessException
import java.math.BigDecimal
import java.time.LocalDate
import java.time.temporal.ChronoUnit
import java.util.UUID

/**
 * A private person accepts a firm's proposal online (V44, flag `firm.proposals`): the information, the early-start
 * statements, the wait, the withdrawal and its settlement, and who may not do each. Made-up names, random ids.
 */
class ConsumerContractTest : JourneyTestBase() {
    @Autowired lateinit var starts: WaitingWork

    @Autowired lateinit var clock: java.time.Clock

    private fun consumerDay(): LocalDate = LocalDate.ofInstant(clock.instant(), java.time.ZoneId.of("Europe/Sofia"))

    private inner class Case(
        kind: String = "person",
        vat: Boolean = false,
        withDetails: Boolean = true,
        lines: List<Map<String, Any?>>? = null,
    ) {
        val firm = newFirm()
        val partner = partner(firm)
        val account = someone()
        val clientId = create("clients", partner, mapOf("name" to "Example Person", "kind" to kind)).id
        val entityId = create("entities", partner, mapOf("clientId" to clientId, "name" to "Example Person", "entityKind" to "person")).id
        val token = tokens.member(account, firm, listOf("contact"))
        val signer = contactOf(partner, clientId)
        val proposalId: String

        init {
            val extra = if (vat) mapOf("vatRegistered" to true, "vatNumber" to "BG000000000") else emptyMap()
            if (withDetails) putDetails(partner, details() + extra).status shouldBe 200
            service(partner, "annual_return", "yearly")
            service(partner, "bookkeeping", "monthly")
            join(account, listOf("sign"))
            val body =
                mapOf(
                    "clientId" to clientId,
                    "entityId" to entityId,
                    "recipientId" to signer.id,
                    "title" to "Example proposal",
                    "lines" to (lines ?: listOf(returnLine())),
                )
            proposalId = create("proposals", partner, body).also { it.status shouldBe 201 }.id
        }

        fun join(
            who: String,
            rights: List<String>,
        ): String {
            val contact = if (who == account) signer else contactOf(partner, clientId)
            val access = create("portal-access", partner, mapOf("clientId" to clientId, "contactId" to contact.id, "rights" to rights))
            joinPortal(access, partner, who).status shouldBe 200
            return tokens.member(who, firm, listOf("contact"))
        }

        fun send() = send(proposalId, partner, record().ifMatch())

        fun record() = get("proposals/$proposalId", partner)

        fun seen() = portalGet("proposals/$proposalId", token).body!!

        fun accept(
            early: Boolean = false,
            extra: Map<String, Any?> = emptyMap(),
        ): Answer {
            val seen = seen()
            val base =
                mapOf(
                    "consent" to true,
                    "signerName" to "Example Person",
                    "contentHash" to seen["contentHash"].asText(),
                    "consumerInformationHash" to seen["consumer"]?.get("informationHash")?.asText(),
                )
            val statements = if (early) earlyStart(seen["consumer"]) else emptyMap()
            return portalPost("proposals/$proposalId/accept", token, base + statements + extra)
        }

        fun withdraw(
            by: String? = token,
            body: Map<String, Any?> = mapOf("statementVersion" to "2026-12", "consumerName" to "Example Person"),
        ) = portalPost("proposals/$proposalId/withdrawal", by, body)

        fun settle(
            percent: String,
            by: Member = partner,
            index: Int = 0,
        ) = create(
            "proposals/$proposalId/consumer-contract/settlement",
            by,
            mapOf("lines" to listOf(mapOf("index" to index, "performedPercent" to percent))),
        )

        fun engagements() = get("engagements?client=$clientId", partner).body!!["items"]

        fun signedEvents() = outboxEvents(PracticeEvents.PROPOSAL_SIGNED, clientId)

        /** Moves the whole contract into the past, as if [days] had gone by (the test owns the schema). */
        fun age(days: Int) {
            onContract("alter table consumer_contract disable trigger user", null)
            onContract(
                "update consumer_contract set concluded_at = concluded_at - make_interval(days => $days), withdrawal_ends_at = " +
                    "withdrawal_ends_at - make_interval(days => $days), starts_at = starts_at - make_interval(days => $days), " +
                    "started_at = started_at - make_interval(days => $days) where proposal_id = ?",
                proposalId,
            )
            onContract("alter table consumer_contract enable trigger user", null)
        }

        fun onContract(
            sql: String,
            id: String?,
        ) = inFirm(firm) {
            val statement = jdbc.sql(sql)
            (if (id == null) statement else statement.param(UUID.fromString(id))).update()
        }

        fun toldFirm(key: String) = notices(firm, key).map { it["recipientIds"].single().asText() }
    }

    private fun returnLine() = mapOf("serviceKey" to "annual_return", "period" to "2026", "fee" to fee("180.00"))

    private fun monthlyLine() = mapOf("serviceKey" to "bookkeeping", "fee" to fee("100.00"))

    private fun earlyStart(consumer: JsonNode) =
        mapOf(
            "expressRequest" to mapOf("textVersion" to consumer["expressRequest"]["version"].asText()),
            "withdrawalAcknowledgement" to mapOf("textVersion" to consumer["withdrawalAcknowledgement"]["version"].asText()),
        )

    @Test
    fun `the person reads who the trader is, what it costs with VAT, the term and the right of withdrawal`() {
        val c = Case(vat = true, lines = listOf(returnLine(), monthlyLine()))
        c.send().status shouldBe 200
        val consumer = c.seen()["consumer"]
        consumer["trader"]["name"].asText() shouldBe "Example Ledger OOD"
        consumer["trader"]["vatNumber"].asText() shouldBe "BG000000000"
        consumer["lines"].map { it["price"]["amount"].asText() } shouldContainExactly listOf("216.00", "120.00")
        consumer["lines"].map { it["basis"].asText() } shouldContainExactly listOf("by_work", "by_time")
        consumer["lines"][0]["vatRate"].asText() shouldBe "20"
        consumer["total"]["amount"].asText() shouldBe "336.00"
        consumer["withdrawalDays"].asInt() shouldBe 14
        consumer["contract"].isNull shouldBe true
        val bg = consumer["text"]["bg"].asText()
        listOf("Example Ledger OOD", "1 Example Street", "office@example.test", "216.00 EUR", "ДДС 20 %", "336.00 EUR", "14 дни")
            .forEach { bg shouldContain it }
        bg shouldContain consumer["modelForm"]["bg"].asText()
        bg shouldContain consumer["expressRequest"]["bg"].asText()
        consumer["text"]["en"].asText() shouldContain consumer["modelForm"]["en"].asText()

        val none = Case()
        none.send()
        none.seen()["consumer"]["lines"][0]["vatRate"].isNull shouldBe true
        none.seen()["consumer"]["text"]["bg"].asText() shouldContain "не начислява ДДС"
    }

    @Test
    fun `a proposal to a private person is refused while the firm's legal details are incomplete, to a company it is not`() {
        val person = Case(withDetails = false)
        person.send().run {
            status shouldBe 409
            code shouldBe "firm_details_incomplete"
            body!!["missing"].size() shouldBeGreaterThan 0
        }
        person.record().body!!["status"]["key"].asText() shouldBe "draft"
        val company = Case(kind = "company", withDetails = false)
        company.send().status shouldBe 200
        company.seen().has("consumer") shouldBe false
        company.accept().status shouldBe 200
        company.engagements().size() shouldBe 1
        company.withdraw().status shouldBe 404
        portalGet("proposals/${company.proposalId}/contract", company.token).status shouldBe 404
    }

    @Test
    fun `accepting quotes the information shown, and the early-start statements go together in the versions shown`() {
        val c = Case()
        c.send()
        c.accept(extra = mapOf("consumerInformationHash" to null)).body!!["errors"][0]["field"].asText() shouldBe "consumerInformationHash"
        c.accept(extra = mapOf("consumerInformationHash" to "0".repeat(64))).code shouldBe "content_changed"
        val shown = mapOf("textVersion" to "2026-12")
        c.accept(extra = mapOf("expressRequest" to shown)).body!!["errors"][0]["field"].asText() shouldBe "withdrawalAcknowledgement"
        c.accept(extra = mapOf("withdrawalAcknowledgement" to shown)).body!!["errors"][0]["field"].asText() shouldBe "expressRequest"
        c.accept(true, mapOf("expressRequest" to mapOf("textVersion" to "2020-01"))).body!!["errors"][0]["code"].asText() shouldBe
            "unknown_version"
        c.engagements().size() shouldBe 0
        c.record().body!!["status"]["key"].asText() shouldBe "viewed"
    }

    @Test
    fun `without the statements nothing starts before the period ends, by hand either, and then it starts once`() {
        val c = Case()
        c.send()
        val accepted = c.accept()
        accepted.status shouldBe 200
        val contract = accepted.body!!["consumer"]["contract"]
        contract["earlyStart"].asBoolean() shouldBe false
        contract["started"].asBoolean() shouldBe false
        contract["canWithdraw"].asBoolean() shouldBe true
        contract["lastDay"].asText() shouldBe consumerDay().plusDays(14).toString()
        c.engagements().size() shouldBe 0
        c.signedEvents().size shouldBe 0
        c.toldFirm("practice.proposal.consumer_accepted") shouldContainExactly listOf(c.partner.sub)
        val byHand = mapOf("entityId" to c.entityId, "serviceKey" to "annual_return", "from" to "2027-01-01", "fee" to fee("180.00"))
        create("engagements", c.partner, byHand).body!!["errors"][0]["code"].asText() shouldBe "within_withdrawal_period"

        starts.runOnce()
        c.engagements().size() shouldBe 0
        c.age(15)
        starts.runOnce()
        starts.runOnce()
        val engagement = c.engagements().single()
        engagement["data"]["from"].asText() shouldBe consumerDay().toString()
        c.signedEvents().single()["engagements"].size() shouldBe 1
        c.seen()["consumer"]["contract"]["started"].asBoolean() shouldBe true
        c.withdraw().code shouldBe "withdrawal_period_over"
    }

    /** Breaks (or repairs) the stored fee of the proposal's only line, so that making its engagement fails. */
    private fun storedFee(
        c: Case,
        amount: String,
    ) = c.onContract("update proposal set data = jsonb_set(data, '{lines,0,fee,amount}', '\"$amount\"') where id = ?", c.proposalId)

    @Test
    fun `a contract that cannot start stops no other, and is tried again (V47)`() {
        val cases = listOf(Case(), Case(), Case())
        cases.forEach {
            it.send()
            it.accept().status shouldBe 200
            it.age(15)
        }
        val (first, broken, last) = cases
        storedFee(broken, "not a sum")
        val run = starts.runOnce()
        run.failed shouldBe 1
        first.engagements().size() shouldBe 1
        last.engagements().size() shouldBe 1
        broken.engagements().size() shouldBe 0
        broken.signedEvents().size shouldBe 0

        starts.runOnce().failed shouldBe 1
        storedFee(broken, "180.00")
        starts.runOnce().failed shouldBe 0
        broken.engagements().size() shouldBe 1
        first.engagements().size() shouldBe 1
    }

    @Test
    fun `with both statements the work starts at once, and accepting again changes nothing`() {
        val c = Case()
        c.send()
        val accepted = c.accept(early = true)
        accepted.body!!["consumer"]["contract"]["earlyStart"].asBoolean() shouldBe true
        accepted.body!!["consumer"]["contract"]["started"].asBoolean() shouldBe true
        c.engagements().size() shouldBe 1
        c.signedEvents().size shouldBe 1
        c.accept(early = true).status shouldBe 200
        starts.runOnce()
        c.engagements().size() shouldBe 1
        c.signedEvents().size shouldBe 1
        notices(c.firm, "practice.proposal.contract_confirmed").size shouldBe 1
    }

    @Test
    fun `the confirmation holds what was accepted and stated, and its notice carries ids only`() {
        val c = Case()
        c.send()
        val information = c.seen()["consumer"]["text"]
        portalGet("proposals/${c.proposalId}/contract", c.token).status shouldBe 404
        c.accept(early = true)
        val copy = portalGet("proposals/${c.proposalId}/contract", c.token).body!!
        val document = copy["document"].asText()
        listOf(information["bg"].asText(), information["en"].asText(), "Example proposal", "Вие заявихте", c.seen()["contentHash"].asText())
            .forEach { document shouldContain it }
        val told = notices(c.firm, "practice.proposal.contract_confirmed").single()
        told["recipientIds"].map { it.asText() } shouldContainExactly listOf(c.account)
        told["recipientAudience"].asText() shouldBe "contact"
        told["refs"].fieldNames().asSequence().toSet() shouldBe setOf("proposalId", "clientId")
    }

    @Test
    fun `a withdrawal while the work waits owes nothing, is received once and nothing starts later`() {
        val c = Case()
        c.send()
        c.accept()
        val received = c.withdraw()
        received.status shouldBe 200
        val withdrawal = received.body!!["contract"]["withdrawal"]
        withdrawal["payable"]["amount"].asText() shouldBe "0.00"
        withdrawal["notOwed"]["amount"].asText() shouldBe "180.00"
        withdrawal["settled"].asBoolean() shouldBe true
        withdrawal["refundBy"].asText() shouldBe consumerDay().plusDays(14).toString()
        received.body!!["contract"]["canWithdraw"].asBoolean() shouldBe false
        val again = c.withdraw(body = mapOf("statementVersion" to "2026-12", "consumerName" to "Somebody Else"))
        again.body!!["contract"]["withdrawal"] shouldBe withdrawal
        c.toldFirm("practice.proposal.consumer_withdrawn").size shouldBe 1
        notices(c.firm, "practice.proposal.withdrawal_received").size shouldBe 1
        c.record().body!!["data"]["consumerWithdrawnAt"].isTextual shouldBe true
        c.record().body!!["status"]["key"].asText() shouldBe "signed"
        portalGet("proposals/${c.proposalId}/contract", c.token).body!!["document"].asText() shouldContain "RECEIPT OF WITHDRAWAL"

        starts.runOnce()
        c.engagements().size() shouldBe 0
        c.signedEvents().size shouldBe 0
    }

    @Test
    fun `after an early start the time served is owed at once and a piece of work when the firm says how much was done`() {
        val c = Case(lines = listOf(returnLine(), monthlyLine()))
        c.send()
        c.accept(early = true)
        val received = c.withdraw().body!!["contract"]["withdrawal"]
        received["settled"].asBoolean() shouldBe false
        received["payable"].isNull shouldBe true
        received["lines"][0]["payable"].isNull shouldBe true
        BigDecimal(received["lines"][1]["payable"]["amount"].asText()).compareTo(BigDecimal.ONE) shouldBe -1
        c.toldFirm("practice.proposal.consumer_withdrawn_settle").size shouldBe 1
        c.engagements().map { it["status"]["key"].asText() }.toSet() shouldBe setOf("ended")
        outboxEvents(PracticeEvents.ENGAGEMENT_ENDED, c.clientId).size shouldBe 2

        c.settle("40", member(c.firm, "reception")).status shouldBe 403
        c.settle("40", partner(newFirm())).status shouldBe 404
        c.settle("140").body!!["errors"][0]["code"].asText() shouldBe "out_of_range"
        c.settle("40", index = 1).status shouldBe 400
        val settled = c.settle("40")
        settled.status shouldBe 200
        val lines = settled.body!!["contract"]["withdrawal"]["lines"]
        lines[0]["payable"]["amount"].asText() shouldBe "72.00"
        settled.body!!["contract"]["withdrawal"]["settled"].asBoolean() shouldBe true
        c.settle("40.0").status shouldBe 200
        c.settle("50").code shouldBe "already_settled"
        notices(c.firm, "practice.proposal.withdrawal_settled").size shouldBe 1
    }

    @Test
    fun `the statement needs its version and a name, and only the person's signing contact makes it`() {
        val c = Case()
        c.send()
        c.withdraw().status shouldBe 404
        c.accept()
        c.withdraw(body = mapOf("statementVersion" to "2020-01", "consumerName" to "Example Person")).status shouldBe 400
        c.withdraw(body = mapOf("statementVersion" to "2026-12", "consumerName" to " ")).body!!["errors"][0]["field"].asText() shouldBe
            "consumerName"
        val uploader = c.join(someone(), listOf("upload"))
        c.withdraw(uploader).status shouldBe 403
        c.withdraw(tokens.member(someone(), c.firm, listOf("contact"))).status shouldBe 404
        c.withdraw(c.partner.token).status shouldBe 403
        c.withdraw(null).status shouldBe 401
        get("proposals/${c.proposalId}/consumer-contract", c.partner).body!!["contract"]["canWithdraw"].asBoolean() shouldBe true
        get("proposals/${c.proposalId}/consumer-contract", partner(newFirm())).status shouldBe 404
    }

    @Test
    fun `a signature through the provider makes no statements, so the work waits`() {
        val c = Case()
        c.send()
        val signed =
            mapOf(
                "eventId" to someone(),
                "outcome" to "signed",
                "occurredAt" to clock.instant().truncatedTo(ChronoUnit.SECONDS).toString(),
            )
        signCallback(c.proposalId, signed).status shouldBe 204
        c.engagements().size() shouldBe 0
        c.seen()["consumer"]["contract"]["earlyStart"].asBoolean() shouldBe false
        c.withdraw().status shouldBe 200
    }

    @Test
    fun `what was shown and agreed never changes, and a proposal sent again carries new information`() {
        val c = Case()
        c.send()
        val first = c.record().body!!["data"]["consumerInformationId"].asText()
        shouldThrow<DataAccessException> {
            c.onContract("update consumer_information set text_bg = 'x' where proposal_id = ?", c.proposalId)
        }
        val withdrawn = move("proposals/${c.proposalId}", c.partner, c.record().ifMatch(), "withdrawn")
        move("proposals/${c.proposalId}", c.partner, withdrawn.ifMatch(), "draft").body!!["data"].has("consumerInformationId") shouldBe
            false
        c.send().status shouldBe 200
        (c.record().body!!["data"]["consumerInformationId"].asText() == first) shouldBe false
        c.accept().status shouldBe 200
        shouldThrow<DataAccessException> {
            c.onContract("update consumer_contract set withdrawal_ends_at = now() where proposal_id = ?", c.proposalId)
        }
    }
}
