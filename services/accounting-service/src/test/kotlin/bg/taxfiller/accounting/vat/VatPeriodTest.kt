package bg.taxfiller.accounting.vat

import bg.taxfiller.accounting.AccountingTestBase
import bg.taxfiller.accounting.Answer
import bg.taxfiller.accounting.FakeVatEngine
import bg.taxfiller.accounting.Member
import bg.taxfiller.accounting.model.EngineUnavailableException
import io.kotest.matchers.collections.shouldContainExactly
import io.kotest.matchers.shouldBe
import io.kotest.matchers.shouldNotBe
import io.kotest.matchers.string.shouldNotContain
import org.junit.jupiter.api.Test
import org.springframework.test.web.servlet.get

/** The VAT month: what it needs before it is checked, who approves, what a close keeps and what reopening does. */
class VatPeriodTest : AccountingTestBase() {
    private fun requireApproval(
        firm: String,
        required: Boolean,
    ) = put("accounting-settings", partner(firm), mapOf("version" to 0, "requireApproval" to required)).status shouldBe 200

    /** A closed month with one sale, in a firm that needs no second person. */
    private fun closedMonth(who: Member): Answer {
        requireApproval(who.firm, false)
        val period = newPeriod(who)
        readyEntry(who, period.id)
        period(period.id, who, "checked").status shouldBe 200
        return period(period.id, who, "closed").also { it.status shouldBe 200 }
    }

    @Test
    fun `a month needs a profile and a VAT registration on one of its days`() {
        val who = accountant(newFirm())
        val entity = entity()
        create("vat/periods", who, mapOf("entityId" to entity, "period" to "2026-03")).body!!["errors"][0]["code"].asText() shouldBe
            "no_profile"
        val ended = listOf(mapOf("vatNumber" to "BG000000000", "ground" to "art96", "from" to "2020-01-01", "to" to "2026-03-01"))
        newProfile(who, entity, mapOf("vatRegistrations" to ended))
        create("vat/periods", who, mapOf("entityId" to entity, "period" to "2026-04")).code shouldBe "not_vat_registered"
        newPeriod(who, "2026-03", entity).status shouldBe 201
        create("vat/periods", who, mapOf("entityId" to entity, "period" to "2026-03")).code shouldBe "duplicate"
        create("vat/periods", who, mapOf("entityId" to entity, "period" to "2026-13")).status shouldBe 400
    }

    @Test
    fun `drafts and blocking findings keep a month from being checked`() {
        val who = accountant(newFirm())
        val period = newPeriod(who)
        val draft = newEntry(who, period.id)
        val missing = period(period.id, who, "checked")
        missing.code shouldBe "period_incomplete"
        missing.body!!["missing"].map { it.asText() } shouldContainExactly listOf("draft_entries")
        move("vat/entries/${draft.id}", who, draft.ifMatch(), "excluded").status shouldBe 200
        readyEntry(who, period.id, mapOf("documentType" to FakeVatEngine.BLOCKED_TYPE))
        val blocked = period(period.id, who, "checked")
        blocked.code shouldBe "return_blocked"
        blocked.body!!["findings"].map { it.asText() } shouldContainExactly listOf(FakeVatEngine.BLOCKING_CODE)
        get("vat/periods/${period.id}", who).body!!["status"]["key"].asText() shouldBe "open"
    }

    @Test
    fun `a second person approves before a close, unless the firm has only one`() {
        val firm = newFirm()
        val preparer = accountant(firm)
        val reviewer = accountant(firm)
        listOf(preparer, reviewer).forEach { joined(it) }
        val period = newPeriod(preparer)
        period(period.id, preparer, "checked").status shouldBe 200
        period(period.id, preparer, "closed").code shouldBe "approval_required"
        period(period.id, preparer, "approved").code shouldBe "reviewer_must_differ"
        period(period.id, assistant(firm), "approved").code shouldBe "permission_missing"
        period(period.id, reviewer, "approved").status shouldBe 200
        period(period.id, preparer, "closed").status shouldBe 200
    }

    @Test
    fun `the only member of a firm approves alone and the history says so`() {
        val alone = partner(newFirm())
        joined(alone)
        val period = newPeriod(alone)
        period(period.id, alone, "checked").status shouldBe 200
        period(period.id, alone, "approved").status shouldBe 200
        get("vat/periods/${period.id}/history", alone).body!!["items"][0]["note"].asText() shouldBe "no_second_reviewer"
    }

    @Test
    fun `a close numbers the ledgers and keeps the return and the files with their checksums`() {
        val who = accountant(newFirm())
        requireApproval(who.firm, false)
        val period = newPeriod(who)
        val later = readyEntry(who, period.id, mapOf("documentDate" to "2026-03-20"))
        val earlier = readyEntry(who, period.id, mapOf("documentDate" to "2026-03-02"))
        val purchase = readyEntry(who, period.id, mapOf("ledger" to "purchases", "amounts" to mapOf("10" to "50.00")))
        period(period.id, who, "checked").status shouldBe 200
        val closed = period(period.id, who, "closed", mapOf("declarantId" to "0000000000"))
        closed.body!!["lock"]["reason"].asText() shouldBe "vat_period_closed"
        listOf(earlier to 1, later to 2, purchase to 1).forEach { (entry, number) ->
            get("vat/entries/${entry.id}", who).body!!["data"]["orderNo"].asInt() shouldBe number
        }
        val snapshot = get("vat/periods/${period.id}/snapshots", who).body!!["items"].single()
        snapshot["revision"].asInt() shouldBe 1
        snapshot["packVersion"].asText() shouldBe "2026.1"
        snapshot["return"]["sales"]["columns"]["11"].asText() shouldBe "200.00"
        snapshot["checksum"].asText().length shouldBe 64
        val file =
            mvc
                .get("/v1/vat/periods/${period.id}/snapshots/1/files/DEKLAR.TXT") { header("Authorization", "Bearer ${who.token}") }
                .andReturn()
                .response
        file.status shouldBe 200
        file.contentAsString shouldBe "DEKLAR 2026-03 0000000000"
        file.getHeader("Cache-Control") shouldBe "no-store"
        get("vat/periods/${period.id}/snapshots/1/files/OTHER.TXT", who).status shouldBe 404
        get("vat/periods/${period.id}", who).body.toString() shouldNotContain "0000000000\""
        get("vat/periods/${period.id}/history", who).body.toString() shouldNotContain "0000000000"
    }

    @Test
    fun `filing asks for the number and a day that has come`() {
        val who = accountant(newFirm())
        val closed = closedMonth(who)
        period(closed.id, who, "filed").body!!["errors"].map { it["field"].asText() } shouldContainExactly
            listOf("input.incomingNumber", "input.filedOn")
        val future = mapOf("incomingNumber" to "22000000", "filedOn" to "2999-01-01")
        period(closed.id, who, "filed", future).body!!["errors"].size() shouldBe 1
        val filed = period(closed.id, who, "filed", mapOf("incomingNumber" to "22000000", "filedOn" to "2026-04-14"))
        filed.body!!["data"]["filed"]["incomingNumber"].asText() shouldBe "22000000"
        filed.body["data"]["filed"]["date"].asText() shouldBe "2026-04-14"
    }

    @Test
    fun `reopening needs a reason, keeps the old close and makes the next return a correction`() {
        val who = accountant(newFirm())
        val closed = closedMonth(who)
        period(closed.id, who, "filed", mapOf("incomingNumber" to "22000000", "filedOn" to "2026-04-14")).status shouldBe 200
        period(closed.id, who, "open").body!!["errors"][0]["field"].asText() shouldBe "input.reason"
        val open = period(closed.id, who, "open", mapOf("reason" to "Пропусната фактура"))
        open.body!!["data"]["filedBefore"].asBoolean() shouldBe true
        open.body["data"]["filed"].isNull shouldBe true
        get("vat/entries?period=${closed.id}", who).body!!["items"][0]["data"]["orderNo"].isNull shouldBe true
        readyEntry(who, closed.id)
        period(closed.id, who, "checked").status shouldBe 200
        engine.asked!!.alreadyFiled shouldBe true
        period(closed.id, who, "closed").status shouldBe 200
        val snapshots = get("vat/periods/${closed.id}/snapshots", who).body!!["items"]
        snapshots.map { it["revision"].asInt() } shouldContainExactly listOf(2, 1)
        snapshots[0]["checksum"].asText() shouldNotBe snapshots[1]["checksum"].asText()
        historyMoves("vat/periods/${closed.id}", who) shouldContainExactly
            listOf("closed", "checked", "open", "filed", "closed", "checked", "-")
        delete("vat/periods/${closed.id}", who, get("vat/periods/${closed.id}", who).ifMatch()).code shouldBe "record_locked"
    }

    @Test
    fun `the credit left open goes to the next month until a person enters another`() {
        val who = accountant(newFirm())
        val closed = closedMonth(who)
        val entity = closed.body!!["data"]["entityId"].asText()
        val next = newPeriod(who, "2026-04", entity)
        get("vat/periods/${next.id}/view", who).body!!["return"]["outcome"]["carriedBefore"].asText() shouldBe "12.34"
        val edited =
            patch("vat/periods/${next.id}", who, next.ifMatch(), mapOf("carriedCredit" to "5", "enteredCells" to mapOf("70" to "1")))
        edited.body!!["data"]["enteredCells"]["70"].asText() shouldBe "1.00"
        get("vat/periods/${next.id}/view", who).body!!["return"]["outcome"]["carriedBefore"].asText() shouldBe "5.00"
        patch("vat/periods/${next.id}", who, edited.ifMatch(), mapOf("enteredCells" to mapOf("700" to "1"))).status shouldBe 400
    }

    @Test
    fun `a carried credit keeps the month it arose in, from the last close or from a person`() {
        val who = accountant(newFirm())
        val closed = closedMonth(who)
        val next = newPeriod(who, "2026-04", closed.body!!["data"]["entityId"].asText())
        get("vat/periods/${next.id}/view", who).status shouldBe 200
        engine.asked!!.openCredits.map { "${it.month} ${it.amount}" } shouldContainExactly listOf("2026-03 12.34")

        val own = mapOf("carriedCredit" to "5", "carriedCreditMonth" to "2026-02")
        val edited = patch("vat/periods/${next.id}", who, next.ifMatch(), own)
        edited.body!!["data"]["carriedCreditMonth"].asText() shouldBe "2026-02"
        get("vat/periods/${next.id}/view", who)
        engine.asked!!.openCredits.map { "${it.month} ${it.amount}" } shouldContainExactly listOf("2026-02 5.00")

        val late = patch("vat/periods/${next.id}", who, edited.ifMatch(), mapOf("carriedCreditMonth" to "2026-04"))
        late.body!!["errors"][0]["field"].asText() shouldBe "carriedCreditMonth"
        // an amount without its month goes as before: tax-engine then says that the month is missing
        patch("vat/periods/${next.id}", who, edited.ifMatch(), mapOf("carriedCreditMonth" to null)).status shouldBe 200
        get("vat/periods/${next.id}/view", who)
        engine.asked!!.openCredits.size shouldBe 0
        engine.asked!!.carriedCredit.toPlainString() shouldBe "5.00"
    }

    @Test
    fun `the month view adds up the ready entries and says what is missing, also without tax-engine`() {
        val who = accountant(newFirm())
        val period = newPeriod(who)
        readyEntry(who, period.id)
        readyEntry(who, period.id, mapOf("amounts" to mapOf("11" to "0.10", "12" to "0.02")))
        newEntry(who, period.id)
        val view = get("vat/periods/${period.id}/view", who).body!!
        view["sales"]["counts"]["ready"].asInt() shouldBe 2
        view["sales"]["totals"]["11"].asText() shouldBe "100.10"
        view["purchases"]["totals"].size() shouldBe 0
        view["missing"].map { it["code"].asText() } shouldContainExactly listOf("draft_entries")
        view["return"]["currency"].asText() shouldBe "EUR"
        view["return"]["cells"][0]["cell"].asText() shouldBe "01"
        engine.failWith = EngineUnavailableException()
        val without = get("vat/periods/${period.id}/view", who)
        without.status shouldBe 200
        without.body!!["return"].isNull shouldBe true
        without.body["engineProblem"].asText() shouldBe "engine_unavailable"
        without.body["sales"]["totals"]["12"].asText() shouldBe "20.02"
        period(period.id, who, "checked").code shouldBe "period_incomplete"
    }

    @Test
    fun `an entry added while tax-engine computes stops the check`() {
        val who = accountant(newFirm())
        val period = newPeriod(who)
        readyEntry(who, period.id)
        engine.beforeAnswer = { newEntry(who, period.id) }
        period(period.id, who, "checked").code shouldBe "entries_changed"
        get("vat/periods/${period.id}", who).body!!["status"]["key"].asText() shouldBe "open"
    }

    @Test
    fun `nothing is closed without tax-engine, or with files of another pack`() {
        val who = accountant(newFirm())
        requireApproval(who.firm, false)
        val period = newPeriod(who)
        period(period.id, who, "checked").status shouldBe 200
        engine.failWith = EngineUnavailableException()
        period(period.id, who, "closed").status shouldBe 503
        engine.failWith = null
        engine.filesChecksum = "another-pack"
        period(period.id, who, "closed").status shouldBe 503
        get("vat/periods/${period.id}/snapshots", who).body!!["items"].size() shouldBe 0
    }

    @Test
    fun `a month opened by mistake is deleted only while it is empty`() {
        val who = accountant(newFirm())
        val period = newPeriod(who)
        val entry = newEntry(who, period.id)
        delete("vat/periods/${period.id}", who, period.ifMatch()).body!!["reason"].asText() shouldBe "has_entries"
        delete("vat/entries/${entry.id}", who, entry.ifMatch()).status shouldBe 204
        delete("vat/periods/${period.id}", who, period.ifMatch()).status shouldBe 204
        get("vat/periods/${period.id}", who).status shouldBe 404
    }
}
