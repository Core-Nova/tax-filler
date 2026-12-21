package bg.taxfiller.billing

import bg.taxfiller.billing.model.ReminderPolicy
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import java.time.Duration
import java.time.Instant

/** The reminder limit's arithmetic alone: the interval, the cap in a rolling period and which of the two binds. */
class ReminderPolicyTest {
    private val policy = ReminderPolicy(Duration.ofHours(24), 2, Duration.ofDays(10))
    private val now = Instant.parse("2026-12-20T10:00:00Z")

    @Test
    fun `nothing sent means allowed`() {
        policy.wait(emptyList(), now) shouldBe null
    }

    @Test
    fun `the interval binds after the last reminder`() {
        val wait = policy.wait(listOf(now.minus(Duration.ofHours(1))), now)!!
        wait.allowedAt shouldBe now.plus(Duration.ofHours(23))
        wait.reason shouldBe "interval"
    }

    @Test
    fun `the cap binds until the second newest reminder leaves the period`() {
        val sent = listOf(now.minus(Duration.ofDays(2)), now.minus(Duration.ofDays(9)))
        val wait = policy.wait(sent, now)!!
        wait.allowedAt shouldBe now.plus(Duration.ofDays(1))
        wait.reason shouldBe "cap"
    }

    @Test
    fun `a reminder exactly at the allowed time passes`() {
        policy.wait(listOf(now.minus(Duration.ofHours(24))), now) shouldBe null
    }
}
