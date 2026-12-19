package bg.taxfiller.conversation

import bg.taxfiller.conversation.model.MailKind
import bg.taxfiller.conversation.model.MailboxKind
import bg.taxfiller.conversation.model.RecordKind
import bg.taxfiller.conversation.model.RecordKinds
import bg.taxfiller.conversation.model.ThreadKind
import bg.taxfiller.conversation.model.TriageItemKind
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
class RecordKindsTest : ConversationTestBase() {
    @Test
    fun `any member reads every kind with its statuses, moves and automatic moves`() {
        val firm = newFirm()
        val answer = get("record-kinds", member(firm, "read-only"))
        answer.status shouldBe 200
        val kinds = answer.body!!["kinds"]
        kinds.map { it["type"].asText() } shouldContainExactly RecordKinds.ALL.all.map { it.type }
        val mailbox = kinds.first { it["type"].asText() == MailboxKind.type }
        mailbox["initialStatus"].asText() shouldBe "setup"
        mailbox["statuses"].map { it["key"].asText() } shouldContainExactly listOf("setup", "testing", "live", "paused")
        val live = mailbox["transitions"].first { it["key"].asText() == "live" }
        live["automatic"].asText() shouldBe "first inbound mail"
        live["from"].map { it.asText() } shouldContainExactly listOf("setup", "testing")
        mailbox["transitions"].first { it["key"].asText() == "pause" }.has("automatic") shouldBe false
        val item = kinds.first { it["type"].asText() == TriageItemKind.type }
        item["transitions"].filter { it.has("automatic") }.map { it["key"].asText() } shouldContainExactly
            listOf("cover", "wake", "wake_assigned", "answered", "answered_assigned")
        val mail = kinds.first { it["type"].asText() == MailKind.type }
        mail["transitions"].first { it["key"].asText() == "send_due" }["automatic"].asText() shouldBe "schedule sweep"
        mail["statuses"].first { it["key"].asText() == "replied" }["terminal"].asBoolean() shouldBe true
        val thread = kinds.first { it["type"].asText() == ThreadKind.type }
        thread["transitions"].first { it["key"].asText() == "message" }["automatic"].asText() shouldBe "new message"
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
    fun `every status is reached from a status the kind is created in by a served move`() {
        for (kind in RecordKinds.ALL.all) {
            val life = kind.lifecycle()
            withClue(kind.type) { reachable(life, kind.creationStatuses) shouldContainExactlyInAnyOrder life.statuses.map { it.key } }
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

    /** The machines of this service have no guards, so the context is not read; the system's machines take [Unit]. */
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

    private fun reachable(
        life: RecordLifecycle,
        start: Set<String>,
    ): Set<String> {
        val seen = start.toMutableSet()
        var grew = true
        while (grew) {
            val next = life.transitions.filter { t -> t.from.any { it in seen } }.map { it.to }
            grew = seen.addAll(next)
        }
        return seen
    }
}
