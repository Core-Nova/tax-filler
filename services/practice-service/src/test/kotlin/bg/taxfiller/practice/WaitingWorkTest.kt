package bg.taxfiller.practice

import bg.taxfiller.practice.service.FirmTransactions
import bg.taxfiller.practice.service.StartRun
import bg.taxfiller.practice.service.WaitingStarts
import bg.taxfiller.practice.service.WaitingWork
import io.kotest.matchers.collections.shouldContainExactly
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import java.util.UUID

/** V47: one pass over the signed work that waited; a contract that fails stays waiting and stops nothing else. */
class WaitingWorkTest : PracticeTestBase() {
    @Autowired lateinit var transactions: FirmTransactions

    /** Work of made-up firms: what waits, what fails when started and what was started. */
    private class Fake(
        val waiting: MutableMap<UUID, List<UUID>>,
        val failing: MutableSet<UUID> = mutableSetOf(),
        val unreadable: Set<UUID> = emptySet(),
    ) : WaitingStarts {
        val started = mutableListOf<UUID>()

        override fun firms(): List<UUID> = waiting.keys.toList()

        override fun due(
            firmId: UUID,
            clientId: UUID?,
        ): List<UUID> {
            check(firmId !in unreadable) { "unreadable" }
            return waiting.getValue(firmId) - started.toSet()
        }

        override fun start(
            firmId: UUID,
            proposalId: UUID,
        ): Boolean {
            check(proposalId !in failing) { "cannot start" }
            return started.add(proposalId)
        }
    }

    private fun id(): UUID = UUID.randomUUID()

    @Test
    fun `one that fails between two good ones of a firm stops neither them nor the next firm, and is tried again`() {
        val (good, bad, after, other) = List(4) { id() }
        val fake = Fake(linkedMapOf(id() to listOf(good, bad, after), id() to listOf(other)), mutableSetOf(bad))
        val work = WaitingWork(transactions, listOf(fake))
        work.runOnce() shouldBe StartRun(started = 3, failed = 1)
        fake.started shouldContainExactly listOf(good, after, other)
        work.runOnce() shouldBe StartRun(started = 0, failed = 1)
        fake.failing.clear()
        work.runOnce() shouldBe StartRun(started = 1, failed = 0)
        fake.started.last() shouldBe bad
    }

    @Test
    fun `a firm that cannot be read stops neither the next firm nor the other kind of waiting work`() {
        val (first, second) = List(2) { id() }
        val broken = id()
        val one = Fake(linkedMapOf(broken to listOf(id()), id() to listOf(first)), unreadable = setOf(broken))
        val two = Fake(linkedMapOf(id() to listOf(second)))
        WaitingWork(transactions, listOf(one, two)).runOnce() shouldBe StartRun(started = 2, failed = 1)
        one.started shouldContainExactly listOf(first)
        two.started shouldContainExactly listOf(second)
    }
}
