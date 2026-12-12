package bg.taxfiller.notification

import bg.taxfiller.notification.model.AccountPreferences
import bg.taxfiller.notification.model.Audience
import bg.taxfiller.notification.model.CatalogueEntry
import bg.taxfiller.notification.model.Channel
import bg.taxfiller.notification.model.ChannelRequest
import bg.taxfiller.notification.model.ChannelSetting
import bg.taxfiller.notification.model.ChannelVerdict
import bg.taxfiller.notification.model.DigestSetting
import bg.taxfiller.notification.model.FirmScope
import bg.taxfiller.notification.model.Mute
import bg.taxfiller.notification.model.MuteKind
import bg.taxfiller.notification.model.NoticeText
import bg.taxfiller.notification.model.SettingSource
import bg.taxfiller.notification.model.TemplateLocale
import bg.taxfiller.notification.service.DeliveryPolicy
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import java.time.Instant
import java.util.UUID

/** AF20: the rules that decide one channel of one notice, with no database: precedence, mutes, "urgent only", digest hold. */
class DeliveryPolicyTest {
    private val policy = DeliveryPolicy()
    private val now = Instant.parse("2026-12-09T10:00:00Z")
    private val account = UUID.randomUUID()
    private val client = UUID.randomUUID()
    private val thread = UUID.randomUUID()
    private val firm = UUID.randomUUID()

    private fun entry(
        locked: Boolean = false,
        urgent: Boolean = false,
        mention: Boolean = false,
        push: Boolean = true,
    ) = CatalogueEntry(
        "some.key",
        Audience.MEMBER,
        TemplateLocale.entries.associateWith { "Label" },
        mapOf(Channel.IN_APP to true, Channel.PUSH to push, Channel.EMAIL to true),
        locked,
        "/firm/today",
        TemplateLocale.entries.associateWith { NoticeText("t", "b") },
        urgent,
        mention,
    )

    private fun prefs(
        vararg own: ChannelSetting,
        digest: DigestSetting? = null,
    ) = AccountPreferences(account, TemplateLocale.BG, null, own.toList(), digest)

    private fun verdict(
        entry: CatalogueEntry,
        channel: Channel,
        scope: FirmScope = FirmScope(firm),
        refs: Map<String, String> = mapOf("clientId" to client.toString()),
        preferences: AccountPreferences = prefs(),
    ) = policy.verdict(ChannelRequest(entry, channel, refs), preferences, scope, now)

    private val allowed = ChannelVerdict.Allow

    @Test
    fun `precedence is the own choice, then the firm default, then the catalogue default`() {
        val e = entry()
        val firmOff = listOf(ChannelSetting("some.key", Channel.PUSH, false))
        val firmOn = listOf(ChannelSetting("some.key", Channel.PUSH, true))
        // catalogue default on
        verdict(e, Channel.PUSH) shouldBe allowed
        // a firm default beats the catalogue
        verdict(e, Channel.PUSH, FirmScope(firm, firmDefaults = firmOff)) shouldBe ChannelVerdict.Block("preference_off")
        // an own choice beats the firm default, both ways
        verdict(
            e,
            Channel.PUSH,
            FirmScope(firm, firmDefaults = firmOff),
            preferences = prefs(ChannelSetting("some.key", Channel.PUSH, true)),
        ) shouldBe
            allowed
        verdict(
            e,
            Channel.PUSH,
            FirmScope(firm, firmDefaults = firmOn),
            preferences = prefs(ChannelSetting("some.key", Channel.PUSH, false)),
        ) shouldBe
            ChannelVerdict.Block("preference_off")
        // a firm default can switch on what the catalogue has off
        verdict(entry(push = false), Channel.PUSH, FirmScope(firm, firmDefaults = firmOn)) shouldBe allowed
    }

    @Test
    fun `where a value comes from and what the default would be`() {
        val e = entry()
        val firmOff = listOf(ChannelSetting("some.key", Channel.PUSH, false))
        val own = prefs(ChannelSetting("some.key", Channel.PUSH, true))
        prefs().sourceOf(e, Channel.PUSH, emptyList()) shouldBe SettingSource.CATALOGUE
        prefs().sourceOf(e, Channel.PUSH, firmOff) shouldBe SettingSource.FIRM
        own.sourceOf(e, Channel.PUSH, firmOff) shouldBe SettingSource.OWN
        own.defaultFor(e, Channel.PUSH, firmOff) shouldBe false
        prefs().defaultFor(e, Channel.PUSH, emptyList()) shouldBe true
    }

    @Test
    fun `a locked key keeps its catalogue default whatever the firm or the person says`() {
        val e = entry(locked = true)
        val off = listOf(ChannelSetting("some.key", Channel.PUSH, false))
        verdict(
            e,
            Channel.PUSH,
            FirmScope(firm, firmDefaults = off),
            preferences = prefs(ChannelSetting("some.key", Channel.PUSH, false)),
        ) shouldBe
            allowed
    }

    @Test
    fun `a muted client or thread stops push and e-mail but not the in-app notice`() {
        val scope = FirmScope(firm, mutes = listOf(Mute(MuteKind.CLIENT, client, null), Mute(MuteKind.THREAD, thread, null)))
        val byClient = mapOf("clientId" to client.toString())
        val byThread = mapOf("threadId" to thread.toString())
        listOf(byClient, byThread).forEach { refs ->
            verdict(entry(), Channel.PUSH, scope, refs) shouldBe ChannelVerdict.Block("muted")
            verdict(entry(), Channel.EMAIL, scope, refs) shouldBe ChannelVerdict.Block("muted")
            verdict(entry(), Channel.IN_APP, scope, refs) shouldBe allowed
        }
        verdict(entry(), Channel.PUSH, scope, mapOf("clientId" to UUID.randomUUID().toString())) shouldBe allowed
        // a thread id in the client ref, or the other way round, matches nothing
        verdict(entry(), Channel.PUSH, scope, mapOf("clientId" to thread.toString())) shouldBe allowed
        verdict(entry(), Channel.PUSH, scope, emptyMap()) shouldBe allowed
    }

    @Test
    fun `urgent, security and mention notices come through a mute`() {
        val scope = FirmScope(firm, mutes = listOf(Mute(MuteKind.CLIENT, client, null)))
        listOf(entry(urgent = true), entry(locked = true), entry(mention = true)).forEach {
            verdict(it, Channel.PUSH, scope) shouldBe allowed
            verdict(it, Channel.EMAIL, scope) shouldBe allowed
        }
    }

    @Test
    fun `a mute that has ended does nothing`() {
        val ended = FirmScope(firm, mutes = listOf(Mute(MuteKind.CLIENT, client, now.minusSeconds(1))))
        verdict(entry(), Channel.PUSH, ended) shouldBe allowed
        val running = FirmScope(firm, mutes = listOf(Mute(MuteKind.CLIENT, client, now.plusSeconds(1))))
        verdict(entry(), Channel.PUSH, running) shouldBe ChannelVerdict.Block("muted")
    }

    @Test
    fun `urgent only keeps only urgent notices off the outside channels, mentions are not urgent`() {
        val scope = FirmScope(firm, urgentOnly = true)
        verdict(entry(), Channel.PUSH, scope) shouldBe ChannelVerdict.Block("urgent_only")
        verdict(entry(mention = true), Channel.EMAIL, scope) shouldBe ChannelVerdict.Block("urgent_only")
        verdict(entry(), Channel.IN_APP, scope) shouldBe allowed
        verdict(entry(urgent = true), Channel.PUSH, scope) shouldBe allowed
        verdict(entry(locked = true), Channel.EMAIL, scope) shouldBe allowed
    }

    @Test
    fun `only non-urgent e-mail of an account with a digest is held for it`() {
        val withDigest = prefs(digest = DigestSetting(8, null))
        policy.holdsForDigest(entry(), Channel.EMAIL, withDigest) shouldBe true
        policy.holdsForDigest(entry(), Channel.PUSH, withDigest) shouldBe false
        policy.holdsForDigest(entry(), Channel.IN_APP, withDigest) shouldBe false
        policy.holdsForDigest(entry(urgent = true), Channel.EMAIL, withDigest) shouldBe false
        policy.holdsForDigest(entry(locked = true), Channel.EMAIL, withDigest) shouldBe false
        policy.holdsForDigest(entry(), Channel.EMAIL, prefs()) shouldBe false
    }
}
