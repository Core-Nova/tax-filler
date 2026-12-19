package bg.taxfiller.notification

import bg.taxfiller.notification.entity.DeviceTokenEntity
import bg.taxfiller.notification.entity.MuteEntity
import bg.taxfiller.notification.entity.PreferenceEntity
import bg.taxfiller.notification.entity.SettingEntity
import bg.taxfiller.notification.model.EmailCategory
import bg.taxfiller.notification.repository.DeviceTokenRepository
import bg.taxfiller.notification.repository.DigestRepository
import bg.taxfiller.notification.repository.EmailPreferenceRepository
import bg.taxfiller.notification.repository.FirmSettingsRepository
import bg.taxfiller.notification.repository.MuteRepository
import bg.taxfiller.notification.repository.PreferenceRepository
import bg.taxfiller.notification.repository.TextPreferenceRepository
import bg.taxfiller.security.TestTokens
import io.kotest.matchers.string.shouldNotContain
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.context.annotation.Import
import org.springframework.test.context.DynamicPropertyRegistry
import org.springframework.test.context.DynamicPropertySource
import org.springframework.test.web.servlet.MockMvc
import org.springframework.test.web.servlet.ResultActionsDsl
import org.springframework.test.web.servlet.get
import java.time.Instant
import java.time.LocalTime
import java.util.UUID

/** AX11: `GET /users/me/export` carries the caller's preference records, no one else's, and no token or number. */
@SpringBootTest(properties = ["taxfiller.notification.nats.enabled=false"])
@AutoConfigureMockMvc
@Import(TestBeans::class, NoticeTestBeans::class)
class AccountPreferenceExportTest {
    companion object {
        @JvmStatic
        @DynamicPropertySource
        fun database(registry: DynamicPropertyRegistry) {
            registry.add("spring.datasource.url") { TestDatabase.url }
            registry.add("spring.flyway.default-schema") { TestDatabase.schema }
        }
    }

    @Autowired lateinit var mvc: MockMvc

    @Autowired lateinit var tokens: TestTokens

    @Autowired lateinit var preferences: PreferenceRepository

    @Autowired lateinit var emailPreferences: EmailPreferenceRepository

    @Autowired lateinit var textPreferences: TextPreferenceRepository

    @Autowired lateinit var digests: DigestRepository

    @Autowired lateinit var mutes: MuteRepository

    @Autowired lateinit var firmSettings: FirmSettingsRepository

    @Autowired lateinit var devices: DeviceTokenRepository

    private val at = Instant.parse("2026-12-09T10:00:00Z")

    private fun export(sub: UUID): ResultActionsDsl {
        val auth = "Bearer ${tokens.user(sub.toString())}"
        return mvc.get("/v1/users/me/export") { header("Authorization", auth) }
    }

    private fun body(sub: UUID): String =
        export(sub)
            .andReturn()
            .response.contentAsString

    @Test
    fun `no preferences gives the empty shape`() {
        export(UUID.randomUUID()).andExpect {
            status { isOk() }
            jsonPath("$.preferences.locale") { value(null) }
            jsonPath("$.preferences.quietHours") { value(null) }
            jsonPath("$.preferences.channels.length()") { value(0) }
            jsonPath("$.preferences.digest") { value(null) }
            jsonPath("$.preferences.texts.viberOptIn") { value(false) }
            jsonPath("$.preferences.urgentOnly.length()") { value(0) }
            jsonPath("$.preferences.mutes.length()") { value(0) }
            jsonPath("$.preferences.email.length()") { value(EmailCategory.entries.size) }
            jsonPath("$.preferences.email[?(@.enabled == false)]") { isEmpty() }
        }
    }

    @Test
    fun `channels, e-mail, texts, quiet hours and digest are listed`() {
        val me = UUID.randomUUID()
        preferences.save(PreferenceEntity(me, "en", LocalTime.of(22, 0), LocalTime.of(7, 30)), at)
        preferences.saveSetting(me, SettingEntity("case.updated", "push", false), at)
        preferences.saveSetting(me, SettingEntity("case.updated", "email", true), at)
        emailPreferences.save(me, EmailCategory.REMINDERS, false, at)
        textPreferences.setViberOptIn(me, true, at)
        digests.save(me, 8, at)
        export(me).andExpect {
            jsonPath("$.preferences.locale") { value("en") }
            jsonPath("$.preferences.quietHours.start") { value("22:00") }
            jsonPath("$.preferences.quietHours.end") { value("07:30") }
            jsonPath("$.preferences.channels.length()") { value(2) }
            jsonPath("$.preferences.channels[0].eventKey") { value("case.updated") }
            jsonPath("$.preferences.channels[0].channel") { value("email") }
            jsonPath("$.preferences.channels[0].enabled") { value(true) }
            jsonPath("$.preferences.channels[1].channel") { value("push") }
            jsonPath("$.preferences.channels[1].enabled") { value(false) }
            jsonPath("$.preferences.email[?(@.category == 'reminders')].enabled") { value(false) }
            jsonPath("$.preferences.email[?(@.category == 'security')].enabled") { value(true) }
            jsonPath("$.preferences.texts.viberOptIn") { value(true) }
            jsonPath("$.preferences.digest.hour") { value(8) }
        }
    }

    @Test
    fun `mutes and urgent only come by id for every firm of the caller`() {
        val me = UUID.randomUUID()
        val firm = UUID.randomUUID()
        val otherFirm = UUID.randomUUID()
        val client = UUID.randomUUID()
        val thread = UUID.randomUUID()
        mutes.save(me, firm, MuteEntity("client", client, null), at)
        mutes.save(me, otherFirm, MuteEntity("thread", thread, Instant.parse("2027-01-01T00:00:00Z")), at)
        firmSettings.setUrgentOnly(me, firm, true, at)
        export(me).andExpect {
            jsonPath("$.preferences.mutes.length()") { value(2) }
            jsonPath("$.preferences.mutes[?(@.id == '$client')].kind") { value("client") }
            jsonPath("$.preferences.mutes[?(@.id == '$client')].firmId") { value(firm.toString()) }
            jsonPath("$.preferences.mutes[?(@.id == '$thread')].until") { value("2027-01-01T00:00:00Z") }
            jsonPath("$.preferences.urgentOnly.length()") { value(1) }
            jsonPath("$.preferences.urgentOnly[0].firmId") { value(firm.toString()) }
            jsonPath("$.preferences.urgentOnly[0].urgentOnly") { value(true) }
        }
    }

    @Test
    fun `another account's preferences never appear, nor a device token`() {
        val me = UUID.randomUUID()
        val other = UUID.randomUUID()
        val firm = UUID.randomUUID()
        val otherClient = UUID.randomUUID()
        preferences.save(PreferenceEntity(other, "en", LocalTime.of(21, 15), LocalTime.of(6, 45)), at)
        preferences.saveSetting(other, SettingEntity("other.key", "sms", true), at)
        textPreferences.setViberOptIn(other, true, at)
        digests.save(other, 17, at)
        mutes.save(other, firm, MuteEntity("client", otherClient, null), at)
        firmSettings.setUrgentOnly(other, firm, true, at)
        preferences.save(PreferenceEntity(me, "bg", null, null), at)
        devices.insert(DeviceTokenEntity(UUID.randomUUID(), me, "index-of-device", "sealed-device-token", "key-1", "ios", at, at))
        val raw = body(me)
        val forbidden =
            listOf(
                other.toString(),
                otherClient.toString(),
                "other.key",
                "21:15",
                "index-of-device",
                "sealed-device-token",
                "tokenSealed",
                "phone",
            )
        forbidden.forEach { raw shouldNotContain it }
        export(me).andExpect {
            jsonPath("$.preferences.quietHours") { value(null) }
            jsonPath("$.preferences.channels.length()") { value(0) }
            jsonPath("$.preferences.digest") { value(null) }
            jsonPath("$.preferences.texts.viberOptIn") { value(false) }
            jsonPath("$.preferences.mutes.length()") { value(0) }
            jsonPath("$.preferences.urgentOnly.length()") { value(0) }
        }
    }
}
