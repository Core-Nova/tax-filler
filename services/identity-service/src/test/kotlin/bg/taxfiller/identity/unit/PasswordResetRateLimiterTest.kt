package bg.taxfiller.identity.unit

import bg.taxfiller.identity.config.IdentityProperties
import bg.taxfiller.identity.model.OneTimeTokens
import bg.taxfiller.identity.repository.PasswordResetRepository
import bg.taxfiller.identity.service.PasswordResetRateLimiter
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import org.mockito.Mockito
import org.mockito.Mockito.mock
import org.mockito.Mockito.never
import org.mockito.Mockito.verify
import org.mockito.Mockito.`when`
import java.time.Duration
import java.time.Instant

/** TP04b: the window limits of password-reset requests, with the counters stubbed; keys are hashes, never addresses. */
class PasswordResetRateLimiterTest {
    private val now = Instant.parse("2027-03-01T09:00:00Z")
    private val since = now.minus(Duration.ofMinutes(60))
    private val hits = mock(PasswordResetRepository::class.java)
    private val props =
        mock(IdentityProperties::class.java).also {
            `when`(it.passwordReset).thenReturn(IdentityProperties.PasswordReset(perAddressLimit = 3, perIpLimit = 10, windowMinutes = 60))
        }
    private val limiter = PasswordResetRateLimiter(hits, props)
    private val addressKey = OneTimeTokens.hash("address:person@example.test")
    private val ipKey = OneTimeTokens.hash("ip:203.0.113.7")

    private fun counters(
        address: Int,
        ip: Int,
    ) {
        `when`(hits.hitsSince("reset_address", addressKey, since)).thenReturn(address)
        `when`(hits.hitsSince("reset_ip", ipKey, since)).thenReturn(ip)
    }

    @Test
    fun `a request under both limits is allowed and recorded under both keys`() {
        counters(address = 2, ip = 9)
        limiter.tryAcquire("person@example.test", "203.0.113.7", now) shouldBe true
        verify(hits).recordHit("reset_address", addressKey, now)
        verify(hits).recordHit("reset_ip", ipKey, now)
        verify(hits).purgeHitsBefore(now.minus(Duration.ofDays(1)))
    }

    @Test
    fun `either limit used up refuses the request and records nothing`() {
        counters(address = 3, ip = 0)
        limiter.tryAcquire("person@example.test", "203.0.113.7", now) shouldBe false
        counters(address = 0, ip = 10)
        limiter.tryAcquire("person@example.test", "203.0.113.7", now) shouldBe false
        verify(hits, never()).recordHit(Mockito.anyString(), Mockito.anyString(), Mockito.any(Instant::class.java) ?: now)
    }

    @Test
    fun `a request without a client address counts under the unknown key`() {
        val unknown = OneTimeTokens.hash("ip:unknown")
        `when`(hits.hitsSince("reset_address", addressKey, since)).thenReturn(0)
        `when`(hits.hitsSince("reset_ip", unknown, since)).thenReturn(0)
        limiter.tryAcquire("person@example.test", null, now) shouldBe true
        verify(hits).recordHit("reset_ip", unknown, now)
    }
}
