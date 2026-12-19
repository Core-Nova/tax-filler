package bg.taxfiller.security.envelope

import io.kotest.assertions.throwables.shouldThrow
import io.kotest.matchers.shouldBe
import io.kotest.matchers.shouldNotBe
import io.kotest.matchers.string.shouldContain
import io.kotest.matchers.string.shouldNotContain
import org.junit.jupiter.api.Test
import java.time.Clock
import java.time.Duration
import java.time.Instant
import java.time.ZoneOffset
import java.util.Base64

/** AC09: envelope round trip, KEK rotation, the owner bound to the wrap, and the cache of unwrapped keys. */
class EnvelopeTest {
    private val k1 = Base64.getEncoder().encodeToString(ByteArray(32) { 1 })
    private val k2 = Base64.getEncoder().encodeToString(ByteArray(32) { 2 })
    private val gcm = AesGcm()

    @Test
    fun `a value sealed with a data key opens again only with that key and the same associated data`() {
        val wrapper = DataKeyWrapper(KeyRing.parse("k1:$k1", "k1", "TEST_KEKS"))
        val dek = wrapper.newDataKey()
        val sealed = gcm.seal(dek, "synthetic value".toByteArray(), "case|col".toByteArray())

        String(gcm.open(dek, sealed, "case|col".toByteArray())) shouldBe "synthetic value"
        shouldThrow<EnvelopeException> { gcm.open(dek, sealed, "case|other".toByteArray()) }
        shouldThrow<EnvelopeException> { gcm.open(wrapper.newDataKey(), sealed, "case|col".toByteArray()) }
        shouldThrow<EnvelopeException> { gcm.open(dek, ByteArray(5), "case|col".toByteArray()) }
    }

    @Test
    fun `a wrapped data key unwraps to the same key for its owner only`() {
        val wrapper = DataKeyWrapper(KeyRing.parse("k1:$k1", "k1", "TEST_KEKS"))
        val dek = wrapper.newDataKey()
        val wrapped = wrapper.wrap(dek, "taxpayer-a")

        wrapped.kekId shouldBe "k1"
        wrapper.unwrap(wrapped, "taxpayer-a").encoded shouldBe dek.encoded
        shouldThrow<EnvelopeException> { wrapper.unwrap(wrapped, "taxpayer-b") }
        shouldThrow<EnvelopeException> { wrapper.unwrap(wrapped.copy(wrapped = "not base64!"), "taxpayer-a") }
        wrapped.toString() shouldNotContain wrapped.wrapped
    }

    @Test
    fun `after a KEK rotation old wraps still open, new ones use the new KEK, and a retired KEK makes its wraps unreadable`() {
        val before = DataKeyWrapper(KeyRing.parse("k1:$k1", "k1", "TEST_KEKS"))
        val dek = before.newDataKey()
        val old = before.wrap(dek, "t")

        val rotated = DataKeyWrapper(KeyRing.parse("k1:$k1,k2:$k2", "k2", "TEST_KEKS"))
        rotated.needsRewrap(old) shouldBe true
        rotated.unwrap(old, "t").encoded shouldBe dek.encoded
        val rewrapped = rotated.wrap(rotated.unwrap(old, "t"), "t")
        rewrapped.kekId shouldBe "k2"
        rotated.needsRewrap(rewrapped) shouldBe false

        val retired = DataKeyWrapper(KeyRing.parse("k2:$k2", "k2", "TEST_KEKS"))
        retired.unwrap(rewrapped, "t").encoded shouldBe dek.encoded
        shouldThrow<EnvelopeException> { retired.unwrap(old, "t") }.message shouldContain "unknown"
    }

    @Test
    fun `the key ring refuses bad settings without printing a key`() {
        val short = Base64.getEncoder().encodeToString(ByteArray(16))
        shouldThrow<IllegalStateException> { KeyRing.parse("", "", "TEST_KEKS") }
        shouldThrow<IllegalStateException> { KeyRing.parse("k1:$short", "", "TEST_KEKS") }.message shouldNotContain short
        shouldThrow<IllegalStateException> { KeyRing.parse("k1:$k1,k1:$k2", "", "TEST_KEKS") }
        shouldThrow<IllegalStateException> { KeyRing.parse("k:1:$k1", "", "TEST_KEKS") }
        shouldThrow<IllegalStateException> { KeyRing.parse("k1:$k1", "k9", "TEST_KEKS") }
        KeyRing.parse("k1:$k1,k2:$k2", "", "TEST_KEKS").activeId shouldBe "k1"
    }

    @Test
    fun `the cache keeps a key for its time to live, evicts on request and stays within its size`() {
        val clock = MutableClock(Instant.parse("2026-12-01T10:00:00Z"))
        val cache = TtlCache<String, String>(Duration.ofMinutes(5), 2, clock)
        cache.put("a", "1")
        cache.get("a") shouldBe "1"
        clock.now = clock.now.plusSeconds(299)
        cache.get("a") shouldBe "1"
        clock.now = clock.now.plusSeconds(1)
        cache.get("a") shouldBe null

        cache.put("a", "1")
        cache.put("b", "2")
        cache.put("c", "3")
        cache.size shouldBe 2
        cache.get("a") shouldBe null
        cache.evict("b")
        cache.get("b") shouldBe null
        var loads = 0
        cache.getOrPut("d") { "4".also { loads++ } } shouldBe "4"
        cache.getOrPut("d") { "4".also { loads++ } } shouldBe "4"
        loads shouldBe 1
        cache.clear()
        cache.size shouldBe 0
    }

    @Test
    fun `a cache with no time to live keeps nothing`() {
        val cache = TtlCache<String, String>(Duration.ZERO, 2, Clock.fixed(Instant.parse("2026-01-01T00:00:00Z"), ZoneOffset.UTC))
        cache.put("a", "1")
        cache.get("a") shouldBe null
        DataKeyWrapper(KeyRing.parse("k1:$k1", "k1", "T")).newDataKey().encoded shouldNotBe ByteArray(32)
    }

    private class MutableClock(
        var now: Instant,
    ) : Clock() {
        override fun getZone() = ZoneOffset.UTC

        override fun withZone(zone: java.time.ZoneId?): Clock = this

        override fun instant(): Instant = now
    }
}
