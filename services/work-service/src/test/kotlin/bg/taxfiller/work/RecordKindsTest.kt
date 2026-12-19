package bg.taxfiller.work

import bg.taxfiller.records.RecordLifecycle
import bg.taxfiller.records.StateMachine
import bg.taxfiller.records.TransitionNotAllowedException
import bg.taxfiller.web.ProblemException
import bg.taxfiller.work.model.ApprovalKind
import bg.taxfiller.work.model.Caller
import bg.taxfiller.work.model.JobKind
import bg.taxfiller.work.model.RecordKind
import bg.taxfiller.work.model.RecordKinds
import bg.taxfiller.work.model.StoredRecord
import bg.taxfiller.work.model.TransitionContext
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
 * through the kind's machines: a pair is a served transition exactly when the machine finds a move for it.
 */
class RecordKindsTest : WorkTestBase() {
    @Test
    fun `any member reads every kind with its statuses, moves and automatic moves`() {
        val firm = newFirm()
        val answer = get("record-kinds", member(firm, "read-only"))
        answer.status shouldBe 200
        val kinds = answer.body!!["kinds"]
        kinds.map { it["type"].asText() } shouldContainExactly RecordKinds.ALL.all.map { it.type }
        val job = kinds.first { it["type"].asText() == JobKind.type }
        job["initialStatus"].asText() shouldBe JobKind.WAITING
        job["statuses"].map { it["key"].asText() } shouldContainExactly
            listOf("waiting", "in_progress", "review", "client_approval", "ready_to_file", "filed", "invoiced")
        job["statuses"].last()["terminal"].asBoolean() shouldBe true
        val invoice = job["transitions"].first { it["key"].asText() == JobKind.INVOICE }
        invoice["automatic"].asText() shouldBe "billing.firm_invoice.issued.v1"
        job["transitions"].first { it["key"].asText() == "start" }.has("automatic") shouldBe false
        val approval = kinds.first { it["type"].asText() == ApprovalKind.type }
        approval["transitions"].map { it["key"].asText() } shouldContainExactly listOf("resend", "approve", "question")
    }

    @Test
    fun `the served transitions are exactly the moves the machines allow`() {
        for (kind in RecordKinds.ALL.all) {
            val life = kind.lifecycle()
            val served = life.transitions.flatMap { t -> t.from.map { it to t.to } }.toSet()
            val enforced = enforcedPairs(kind)
            withClue(kind.type) { served shouldContainExactlyInAnyOrder enforced }
        }
    }

    @Test
    fun `every status is reached from the initial one by a served move`() {
        for (kind in RecordKinds.ALL.all) {
            val life = kind.lifecycle()
            withClue(kind.type) { reachable(life) shouldContainExactlyInAnyOrder life.statuses.map { it.key } }
        }
    }

    private fun enforcedPairs(kind: RecordKind): Set<Pair<String, String>> {
        val machines = listOf(kind.machine) + kind.otherMoves
        val statuses = kind.machine.statuses
        return statuses
            .flatMap { from -> statuses.map { from to it } }
            .filter { (from, to) -> machines.any { allows(it, from, to) } }
            .toSet()
    }

    private fun allows(
        machine: StateMachine<TransitionContext>,
        from: String,
        to: String,
    ): Boolean {
        val record = StoredRecord(UUID.randomUUID(), FIRM, null, 1, from, JsonNodeFactory.instance.objectNode(), NOW, NOW)
        val context = TransitionContext(Caller.system(FIRM), record, emptyMap())
        return try {
            machine.move(from, to, context).to == to
        } catch (_: TransitionNotAllowedException) {
            false
        } catch (_: ProblemException) {
            true // the move exists; a guard refused this record (a job without a preparer)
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
