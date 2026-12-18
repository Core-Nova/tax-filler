package bg.taxfiller.security.rotation

import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test

/** P07: the walk in batches, compare-and-set losses and unreadable rows left behind, the usage report and its sink. */
class KeyRotationJobTest {
    /** Rows by id with the key id that seals them; ids in [unreadable] never open, ids in [racing] lose the compare-and-set once. */
    private class Rows(
        count: Int,
        keyId: String,
        val unreadable: Set<Int> = emptySet(),
        val racing: MutableSet<Int> = mutableSetOf(),
    ) : ResealSource<Int> {
        val keys = (1..count).associateWith { keyId }.toSortedMap()

        override val name = "rows"

        override fun due(
            activeKeyId: String,
            after: Int?,
            limit: Int,
        ): List<Int> = keys.filter { (id, key) -> key != activeKeyId && id > (after ?: 0) }.keys.take(limit)

        override fun reseal(
            row: Int,
            activeKeyId: String,
        ): ResealOutcome =
            when {
                row in unreadable -> ResealOutcome.UNREADABLE
                racing.remove(row) -> ResealOutcome.CHANGED
                else -> ResealOutcome.RESEALED.also { keys[row] = activeKeyId }
            }

        override fun usage(): Map<String, Long> =
            keys.values
                .groupingBy { it }
                .eachCount()
                .mapValues { it.value.toLong() }
    }

    @Test
    fun `a tick moves one batch and the walk goes on where it stopped`() {
        val rows = Rows(5, "k1")
        val job = KeyRotationJob("test", listOf(rows), "k2", batch = 2)

        job.tick().single().resealed shouldBe 2
        job.tick().single().resealed shouldBe 2
        val last = job.tick().single()

        last.resealed shouldBe 1
        last.finished shouldBe true
        rows.keys.values.toSet() shouldBe setOf("k2")
        job.tick().single().resealed shouldBe 0
    }

    @Test
    fun `unreadable rows are skipped and counted, a lost compare-and-set is taken on a later walk`() {
        val rows = Rows(4, "k1", unreadable = setOf(2), racing = mutableSetOf(3))
        val job = KeyRotationJob("test", listOf(rows), "k2", batch = 10)

        val first = job.tick().single()
        first.resealed shouldBe 2
        first.changed shouldBe 1
        first.unreadable shouldBe 1
        job.resealAll() shouldBe 1

        rows.keys shouldBe mapOf(1 to "k2", 2 to "k1", 3 to "k2", 4 to "k2")
    }

    @Test
    fun `the report counts rows per key id and hands the old ones to the sink`() {
        val rows = Rows(3, "k1")
        val seen = mutableListOf<Long>()
        val job =
            KeyRotationJob("test", listOf(rows), "k2", batch = 2) { service, usage ->
                service shouldBe "test"
                seen += usage.single().oldRows
            }

        job.report().single().rowsByKeyId shouldBe mapOf("k1" to 3L)
        job.resealAll() shouldBe 3
        val after = job.report().single()

        after.oldRows shouldBe 0
        after.rowsByKeyId shouldBe mapOf("k2" to 3L)
        seen shouldBe listOf(3L, 0L)
    }
}
