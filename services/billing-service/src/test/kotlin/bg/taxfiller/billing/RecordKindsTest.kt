package bg.taxfiller.billing

import bg.taxfiller.billing.model.Caller
import bg.taxfiller.billing.model.ExtraWorkKind
import bg.taxfiller.billing.model.InvoiceKind
import bg.taxfiller.billing.model.RecordKind
import bg.taxfiller.billing.model.RecordKinds
import bg.taxfiller.billing.model.StoredRecord
import bg.taxfiller.billing.model.TransitionContext
import bg.taxfiller.records.RecordLifecycle
import bg.taxfiller.records.TransitionNotAllowedException
import bg.taxfiller.web.ProblemException
import com.fasterxml.jackson.databind.node.JsonNodeFactory
import io.kotest.assertions.withClue
import io.kotest.matchers.collections.shouldContainExactly
import io.kotest.matchers.collections.shouldContainExactlyInAnyOrder
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import java.time.Instant
import java.util.UUID

/**
 * AF52: `GET /v1/record-kinds` serves each kind's lifecycle as the code enforces it. Every pair of statuses is tried
 * through the kind's machine: a pair is a served transition exactly when the machine finds a move for it.
 */
class RecordKindsTest : BillingTestBase() {
    @Test
    fun `any member reads every kind with its statuses, moves and automatic moves`() {
        val firm = newFirm()
        val answer = get("record-kinds", member(firm, "read-only"))
        answer.status shouldBe 200
        val kinds = answer.body!!["kinds"]
        kinds.map { it["type"].asText() } shouldContainExactly RecordKinds.ALL.all.map { it.type }
        val invoice = kinds.first { it["type"].asText() == InvoiceKind.type }
        invoice["initialStatus"].asText() shouldBe InvoiceKind.DRAFT
        invoice["statuses"].map { it["key"].asText() } shouldContainExactly
            listOf("draft", "issued", "partial", "paid", "overdue", "credited")
        invoice["statuses"].map { it["terminal"].asBoolean() } shouldContainExactly
            listOf(false, false, false, false, false, true)
        val automatic = invoice["transitions"].associate { it["key"].asText() to it["automatic"]?.asText() }
        automatic shouldBe
            mapOf(
                "issue" to null,
                "credit" to null,
                "pay_part" to "payment.recorded",
                "pay" to "payment.recorded",
                "overdue" to "overdue_sweep",
            )
        val work = kinds.first { it["type"].asText() == ExtraWorkKind.type }
        work["transitions"].first { it["key"].asText() == "bill" }["automatic"].asText() shouldBe "billing.firm_invoice.issued.v1"
        work["transitions"].first { it["key"].asText() == "unbill" }["automatic"].asText() shouldBe "billing.firm_invoice.credited.v1"
        work["transitions"].first { it["key"].asText() == "writeoff" }.has("automatic") shouldBe false
    }

    @Test
    fun `the served transitions are exactly the moves the machines allow`() {
        for (kind in RecordKinds.ALL.all) {
            val life = kind.lifecycle()
            val served = life.transitions.flatMap { t -> t.from.map { it to t.to } }.toSet()
            withClue(kind.type) { served shouldContainExactlyInAnyOrder enforcedPairs(kind) }
        }
    }

    @Test
    fun `every status is reached from the initial one by a served move`() {
        for (kind in RecordKinds.ALL.all) {
            val life = kind.lifecycle()
            withClue(kind.type) { reachable(life) shouldContainExactlyInAnyOrder life.statuses.map { it.key } }
        }
    }

    @Test
    fun `a member is refused a move only the system makes`() {
        val partner = partner(newFirm())
        val invoice = issue(newInvoice(partner), partner)
        move("invoices/${invoice.id}", partner, invoice.ifMatch(), "paid").code shouldBe "permission_missing"
        move("invoices/${invoice.id}", partner, invoice.ifMatch(), "overdue").code shouldBe "permission_missing"
        val work = newExtraWork(partner)
        move("extra-work/${work.id}", partner, work.ifMatch(), "billed").code shouldBe "permission_missing"
    }

    private fun enforcedPairs(kind: RecordKind): Set<Pair<String, String>> {
        val statuses = kind.machine.statuses
        return statuses
            .flatMap { from -> statuses.map { from to it } }
            .filter { (from, to) -> allows(kind, from, to) }
            .toSet()
    }

    private fun allows(
        kind: RecordKind,
        from: String,
        to: String,
    ): Boolean {
        val record = StoredRecord(UUID.randomUUID(), FIRM, null, 1, from, JsonNodeFactory.instance.objectNode(), NOW, NOW)
        val context = TransitionContext(Caller.system(FIRM), record, emptyMap())
        return try {
            kind.machine.move(from, to, context).to == to
        } catch (_: TransitionNotAllowedException) {
            false
        } catch (_: ProblemException) {
            true // the move exists; a guard refused this record
        }
    }

    private fun reachable(life: RecordLifecycle): Set<String> {
        val seen = mutableSetOf(life.initialStatus)
        var grew = true
        while (grew) {
            val next = life.transitions.filter { t -> t.from.any { it in seen } }.map { it.to }
            grew = seen.addAll(next)
        }
        return seen
    }

    private companion object {
        val FIRM: UUID = UUID.fromString("00000000-0000-4000-8000-0000000000f1")
        val NOW: Instant = Instant.parse("2026-12-01T10:00:00Z")
    }
}
