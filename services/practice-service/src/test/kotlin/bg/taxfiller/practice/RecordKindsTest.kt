package bg.taxfiller.practice

import bg.taxfiller.practice.model.ClientGroupKind
import bg.taxfiller.practice.model.PortalAccessKind
import bg.taxfiller.practice.model.ProposalKind
import bg.taxfiller.practice.model.RecordKind
import bg.taxfiller.practice.model.RecordKinds
import bg.taxfiller.records.RecordLifecycle
import bg.taxfiller.records.StateMachine
import bg.taxfiller.records.TransitionNotAllowedException
import io.kotest.assertions.withClue
import io.kotest.matchers.collections.shouldContainExactly
import io.kotest.matchers.collections.shouldContainExactlyInAnyOrder
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test

/**
 * AF52: `GET /v1/record-kinds` serves each kind's lifecycle as the code enforces it. Every pair of statuses is tried
 * through the kind's machines: a pair is a served transition exactly when a machine finds a move for it.
 */
class RecordKindsTest : PracticeTestBase() {
    @Test
    fun `any member reads every kind with its statuses, moves and automatic moves`() {
        val firm = newFirm()
        val answer = get("record-kinds", member(firm, "read-only"))
        answer.status shouldBe 200
        val kinds = answer.body!!["kinds"]
        kinds.map { it["type"].asText() } shouldContainExactly RecordKinds.ALL.all.map { it.type }
        val client = kinds.first { it["type"].asText() == ClientGroupKind.type }
        client["initialStatus"].asText() shouldBe "prospect"
        client["statuses"].map { it["key"].asText() } shouldContainExactly listOf("prospect", "client", "leaving", "former", "lost")
        client["transitions"].first { it["key"].asText() == "activate" }["automatic"].asText() shouldBe
            "proposal.signed or engagement.started"
        client["transitions"].first { it["key"].asText() == "offboard" }.has("automatic") shouldBe false
        val proposal = kinds.first { it["type"].asText() == ProposalKind.type }
        proposal["transitions"].filter { it.has("automatic") }.map { it["key"].asText() } shouldContainExactly
            listOf("view", "sign", "refuse", "expire")
        val access = kinds.first { it["type"].asText() == PortalAccessKind.type }
        access["transitions"].first { it["key"].asText() == "join" }["automatic"].asText() shouldBe "identity.firm.contact_joined.v1"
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

    private fun enforcedPairs(kind: RecordKind): Set<Pair<String, String>> {
        val machines = listOf(kind.machine) + kind.otherMoves
        val statuses = kind.machine.statuses
        return statuses
            .flatMap { from -> statuses.map { from to it } }
            .filter { (from, to) -> machines.any { allows(it, from, to) } }
            .toSet()
    }

    /** The machines of this service have no guards on their own, so the context is not read; system machines take [Unit]. */
    @Suppress("UNCHECKED_CAST")
    private fun allows(
        machine: StateMachine<*>,
        from: String,
        to: String,
    ): Boolean =
        try {
            (machine as StateMachine<Any?>).move(from, to, Unit)
            true
        } catch (_: TransitionNotAllowedException) {
            false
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
}
