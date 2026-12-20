package bg.taxfiller.notification

import bg.taxfiller.notification.mapper.CatalogueYamlMapper
import bg.taxfiller.notification.model.Audience
import bg.taxfiller.notification.model.CatalogueEntry
import bg.taxfiller.notification.model.FeatureFlags
import bg.taxfiller.notification.model.NoticeCommand
import bg.taxfiller.notification.model.NoticeRefusal
import bg.taxfiller.notification.repository.ClasspathCatalogueRepository
import bg.taxfiller.notification.service.AudienceGuard
import io.kotest.matchers.collections.shouldNotBeEmpty
import io.kotest.matchers.nulls.shouldBeNull
import io.kotest.matchers.shouldBe
import io.kotest.matchers.string.shouldContain
import io.kotest.matchers.string.shouldNotContain
import org.junit.jupiter.api.Test
import org.springframework.core.io.DefaultResourceLoader
import java.util.UUID

/** V27: the audience a command declares is checked against the key's, and a restricted key needs one (no database). */
class AudienceGuardTest {
    private val catalogue = ClasspathCatalogueRepository(DefaultResourceLoader(), CatalogueYamlMapper()).catalogue()
    private val flags = FakeFlags()
    private val metrics = FakeMetrics()
    private val guard = AudienceGuard(flags, metrics)
    private val firm = UUID.randomUUID()

    private fun command(
        entry: CatalogueEntry,
        declared: String?,
    ) = NoticeCommand(UUID.randomUUID(), firm, entry.key, listOf(UUID.randomUUID().toString()), emptyMap(), declared)

    private val restricted = catalogue.entries.values.filter { it.restricted }
    private val open = catalogue.entries.values.filter { !it.restricted && it.audience != Audience.ACCOUNT }

    @Test
    fun `every restricted key is enforced, its own audience passes, the other audience, an unknown code and none are refused`() {
        restricted.shouldNotBeEmpty()
        restricted.forEach { entry ->
            val other = Audience.entries.first { it != entry.audience && it != Audience.ACCOUNT }
            guard.refusal(entry, command(entry, entry.audience.code)).shouldBeNull()
            guard.refusal(entry, command(entry, other.code)) shouldBe NoticeRefusal.AUDIENCE_MISMATCH
            guard.refusal(entry, command(entry, "partner")) shouldBe NoticeRefusal.AUDIENCE_MISMATCH
            guard.refusal(entry, command(entry, null)) shouldBe NoticeRefusal.AUDIENCE_UNDECLARED
        }
    }

    @Test
    fun `with strict mode off an undeclared restricted key goes through and is counted as would refuse`() {
        flags.off += FeatureFlags.AUDIENCE_STRICT
        val entry = restricted.first()
        val captured = LogCapture()
        captured.use { guard.refusal(entry, command(entry, null)).shouldBeNull() }
        metrics.wouldRefuseCount(NoticeRefusal.AUDIENCE_UNDECLARED) shouldBe 1
        metrics.refusedCount(NoticeRefusal.AUDIENCE_UNDECLARED) shouldBe 0
        captured.text() shouldContain "audience_undeclared"
        // a declared mismatch is refused whatever the flag says
        guard.refusal(entry, command(entry, Audience.CONTACT.code)) shouldBe NoticeRefusal.AUDIENCE_MISMATCH
    }

    @Test
    fun `a key that is not restricted is unchanged without a declaration, and refused when the declaration differs`() {
        open.shouldNotBeEmpty()
        open.forEach { entry ->
            guard.refusal(entry, command(entry, null)).shouldBeNull()
            guard.refusal(entry, command(entry, entry.audience.code)).shouldBeNull()
            val other = if (entry.audience == Audience.MEMBER) Audience.CONTACT else Audience.MEMBER
            guard.refusal(entry, command(entry, other.code)) shouldBe NoticeRefusal.AUDIENCE_MISMATCH
        }
        metrics.wouldRefuseCount(NoticeRefusal.AUDIENCE_UNDECLARED) shouldBe 0
    }

    @Test
    fun `the log line of a lenient pass has codes and ids, never the recipients`() {
        flags.off += FeatureFlags.AUDIENCE_STRICT
        val entry = restricted.first()
        val recipient = UUID.randomUUID().toString()
        val captured = LogCapture()
        captured.use {
            guard.refusal(entry, NoticeCommand(UUID.randomUUID(), firm, entry.key, listOf(recipient), emptyMap(), null))
        }
        captured.text() shouldNotContain recipient
    }
}
