package bg.taxfiller.compliance

import bg.taxfiller.compliance.model.AmlFileKind
import bg.taxfiller.compliance.model.Caller
import bg.taxfiller.compliance.model.RecordKind
import bg.taxfiller.compliance.model.RecordKinds
import bg.taxfiller.compliance.model.StoredRecord
import bg.taxfiller.compliance.model.TransitionContext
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
 * through the kind's machine: a pair is a served transition exactly when the machine finds a move for it. The service
 * moves no record outside `/transitions` (a file moves by its members' decisions), so it serves no automatic move.
 */
class RecordKindsTest : ComplianceTestBase() {
    @Test
    fun `any member reads the AML file's statuses and moves`() {
        val firm = newFirm()
        val answer = get("record-kinds", member(firm, "read-only"))
        answer.status shouldBe 200
        val kinds = answer.body!!["kinds"]
        kinds.map { it["type"].asText() } shouldContainExactly RecordKinds.ALL.all.map { it.type }
        val file = kinds.first { it["type"].asText() == AmlFileKind.type }
        file["initialStatus"].asText() shouldBe "draft"
        file["statuses"].map { it["key"].asText() } shouldContainExactly listOf("draft", "submitted", "approved", "rejected", "rereview")
        file["statuses"].filter { it["terminal"].asBoolean() }.map { it["key"].asText() } shouldContainExactly listOf("rejected")
        file["transitions"].map { it["key"].asText() } shouldContainExactly listOf("submit", "approve", "reject", "rereview")
        file["transitions"].any { it.has("automatic") } shouldBe false
        file["transitions"].first { it["key"].asText() == "reject" }["input"].map { it.asText() } shouldContainExactly listOf("comment")
    }

    @Test
    fun `the served transitions are exactly the moves the machine allows`() {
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
        val record = StoredRecord(UUID.randomUUID(), FIRM, UUID.randomUUID(), 1, from, JsonNodeFactory.instance.objectNode(), NOW, NOW)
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
