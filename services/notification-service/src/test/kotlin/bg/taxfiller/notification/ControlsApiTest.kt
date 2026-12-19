package bg.taxfiller.notification

import bg.taxfiller.security.TestTokens
import org.junit.jupiter.api.AfterEach
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.context.annotation.Import
import org.springframework.http.MediaType
import org.springframework.test.context.DynamicPropertyRegistry
import org.springframework.test.context.DynamicPropertySource
import org.springframework.test.web.servlet.MockMvc
import org.springframework.test.web.servlet.MockMvcResultMatchersDsl
import org.springframework.test.web.servlet.ResultActionsDsl
import org.springframework.test.web.servlet.delete
import org.springframework.test.web.servlet.get
import org.springframework.test.web.servlet.put
import java.time.Instant
import java.util.UUID

/**
 * AF20 over HTTP: the caller's mutes and "urgent only" in their active firm, the firm's defaults (read with `firm.read`,
 * changed with `firm.manage`), and the digest and reset parts of the preferences. A firm sees its own only.
 */
@SpringBootTest(properties = ["taxfiller.notification.nats.enabled=false"])
@AutoConfigureMockMvc
@Import(TestBeans::class, NoticeTestBeans::class)
class ControlsApiTest {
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

    @Autowired lateinit var flags: FakeFlags

    @Autowired lateinit var clock: MutableClock

    private val firm = UUID.randomUUID().toString()
    private val otherFirm = UUID.randomUUID().toString()

    @BeforeEach
    fun on() {
        flags.on = true
        flags.off.clear()
        clock.now = Instant.parse("2026-12-09T10:00:00Z")
    }

    @AfterEach
    fun off() {
        flags.off.clear()
    }

    private fun member(
        sub: UUID,
        role: String = "accountant",
        ws: String = firm,
    ) = "Bearer ${tokens.member(sub.toString(), ws, listOf(role))}"

    private fun put(
        path: String,
        auth: String,
        body: String,
    ): ResultActionsDsl =
        mvc.put(path) {
            header("Authorization", auth)
            contentType = MediaType.APPLICATION_JSON
            content = body
        }

    private fun MockMvcResultMatchersDsl.problem(
        code: String,
        field: String? = null,
    ) {
        jsonPath("$.code") { value(code) }
        if (field != null) jsonPath("$.errors[0].field") { value(field) }
    }

    private fun muteBody(
        kind: String = "client",
        id: String = UUID.randomUUID().toString(),
        until: String? = null,
    ) = """{"kind":"$kind","sourceId":"$id"${until?.let { ""","until":"$it"""" }.orEmpty()}}"""

    @Test
    fun `mutes are listed, ended on request and kept per person and per firm`() {
        val me = UUID.randomUUID()
        val client = UUID.randomUUID().toString()
        val thread = UUID.randomUUID().toString()
        put("/v1/notifications/controls/mutes", member(me), muteBody("client", client)).andExpect {
            status { isOk() }
            jsonPath("$.mutes.length()") { value(1) }
            jsonPath("$.mutes[0].kind") { value("client") }
            jsonPath("$.mutes[0].sourceId") { value(client) }
            jsonPath("$.urgentOnly") { value(false) }
        }
        val until = clock.now.plusSeconds(3600).toString()
        put("/v1/notifications/controls/mutes", member(me), muteBody("thread", thread, until)).andExpect {
            status { isOk() }
            jsonPath("$.mutes.length()") { value(2) }
        }
        // someone else in the firm, and the same person in another firm, see none of it
        mvc.get("/v1/notifications/controls") { header("Authorization", member(UUID.randomUUID())) }.andExpect {
            status { isOk() }
            jsonPath("$.mutes.length()") { value(0) }
        }
        mvc.get("/v1/notifications/controls") { header("Authorization", member(me, ws = otherFirm)) }.andExpect {
            status { isOk() }
            jsonPath("$.mutes.length()") { value(0) }
        }
        mvc
            .delete("/v1/notifications/controls/mutes/client/$client") { header("Authorization", member(me, ws = otherFirm)) }
            .andExpect { status { isNotFound() } }
        mvc
            .delete("/v1/notifications/controls/mutes/client/$client") { header("Authorization", member(me)) }
            .andExpect { status { isNoContent() } }
        mvc
            .delete("/v1/notifications/controls/mutes/client/$client") { header("Authorization", member(me)) }
            .andExpect { status { isNotFound() } }
        mvc
            .delete("/v1/notifications/controls/mutes/planet/$client") { header("Authorization", member(me)) }
            .andExpect { status { isNotFound() } }
        mvc.get("/v1/notifications/controls") { header("Authorization", member(me)) }.andExpect {
            jsonPath("$.mutes.length()") { value(1) }
            jsonPath("$.mutes[0].kind") { value("thread") }
        }
    }

    @Test
    fun `a bad mute is 400 with a code and the field`() {
        val me = UUID.randomUUID()
        val past = clock.now.minusSeconds(60).toString()
        val farAway = clock.now.plusSeconds(400L * 24 * 3600).toString()
        listOf(
            muteBody("planet") to "kind",
            muteBody("client", "not-an-id") to "sourceId",
            muteBody("client", until = past) to "until",
            muteBody("thread", until = farAway) to "until",
        ).forEach { (body, field) ->
            put("/v1/notifications/controls/mutes", member(me), body).andExpect {
                status { isBadRequest() }
                problem("validation_failed", field)
            }
        }
    }

    @Test
    fun `urgent only is switched on and off per firm`() {
        val me = UUID.randomUUID()
        put("/v1/notifications/controls/urgent-only", member(me), """{"enabled":true}""").andExpect {
            status { isOk() }
            jsonPath("$.urgentOnly") { value(true) }
        }
        mvc.get("/v1/notifications/controls") { header("Authorization", member(me, ws = otherFirm)) }.andExpect {
            jsonPath("$.urgentOnly") { value(false) }
        }
        put("/v1/notifications/controls/urgent-only", member(me), """{"enabled":false}""").andExpect {
            jsonPath("$.urgentOnly") { value(false) }
        }
    }

    @Test
    fun `without an active firm, or with the flag off, the controls are not there`() {
        val me = UUID.randomUUID()
        mvc
            .get("/v1/notifications/controls") { header("Authorization", "Bearer ${tokens.user(me.toString())}") }
            .andExpect { status { isNotFound() } }
        mvc
            .get("/v1/notifications/firm-defaults") { header("Authorization", "Bearer ${tokens.user(me.toString())}") }
            .andExpect { status { isNotFound() } }
        flags.on = false
        mvc.get("/v1/notifications/controls") { header("Authorization", member(me)) }.andExpect { status { isNotFound() } }
        mvc.get("/v1/notifications/firm-defaults") { header("Authorization", member(me, "partner")) }.andExpect { status { isNotFound() } }
    }

    @Test
    fun `a partner sets the firm defaults, members read them, others are refused and another firm sees none`() {
        val partner = member(UUID.randomUUID(), "partner")
        val body = """{"settings":[{"eventKey":"work.job.assigned","channel":"push","enabled":false}]}"""
        put("/v1/notifications/firm-defaults", partner, body).andExpect {
            status { isOk() }
            jsonPath("$.notifications[?(@.eventKey == 'work.job.assigned')].channels[?(@.channel == 'push')].enabled") { value(false) }
            jsonPath("$.notifications[?(@.eventKey == 'work.job.assigned')].channels[?(@.channel == 'push')].overridden") { value(true) }
            jsonPath("$.notifications[?(@.eventKey == 'work.job.assigned')].channels[?(@.channel == 'push')].catalogueDefault") {
                value(true)
            }
        }
        // an accountant has firm.read, not firm.manage
        mvc.get("/v1/notifications/firm-defaults") { header("Authorization", member(UUID.randomUUID())) }.andExpect {
            status { isOk() }
            jsonPath("$.notifications[?(@.eventKey == 'work.job.assigned')].channels[?(@.channel == 'push')].enabled") { value(false) }
        }
        put("/v1/notifications/firm-defaults", member(UUID.randomUUID()), body).andExpect { status { isForbidden() } }
        // another firm: its own, untouched
        mvc.get("/v1/notifications/firm-defaults") { header("Authorization", member(UUID.randomUUID(), "partner", otherFirm)) }.andExpect {
            jsonPath("$.notifications[?(@.eventKey == 'work.job.assigned')].channels[?(@.channel == 'push')].enabled") { value(true) }
            jsonPath("$.notifications[?(@.eventKey == 'work.job.assigned')].channels[?(@.channel == 'push')].overridden") { value(false) }
        }
        put("/v1/notifications/firm-defaults", member(UUID.randomUUID(), "partner", otherFirm), body).andExpect { status { isOk() } }
        put(
            "/v1/notifications/firm-defaults",
            partner,
            """{"settings":[{"eventKey":"work.job.assigned","channel":"push","reset":true}]}""",
        ).andExpect {
            jsonPath("$.notifications[?(@.eventKey == 'work.job.assigned')].channels[?(@.channel == 'push')].overridden") { value(false) }
        }
    }

    @Test
    fun `a bad firm default is 400`() {
        val partner = member(UUID.randomUUID(), "partner")
        listOf(
            """{"settings":[{"eventKey":"no.such_key","channel":"push","enabled":false}]}""" to "settings[0].eventKey",
            """{"settings":[{"eventKey":"conversation.mention","channel":"sms","enabled":true}]}""" to "settings[0].channel",
            """{"settings":[{"eventKey":"conversation.mention","channel":"fax","enabled":true}]}""" to "settings[0].channel",
            """{"settings":[{"eventKey":"conversation.mention","channel":"push"}]}""" to "settings[0].enabled",
        ).forEach { (body, field) ->
            put("/v1/notifications/firm-defaults", partner, body).andExpect {
                status { isBadRequest() }
                problem("validation_failed", field)
            }
        }
    }

    @Test
    fun `the preferences show where a value comes from, and a reset goes back to the firm default`() {
        val me = UUID.randomUUID()
        val grid = "$.notifications[?(@.eventKey == 'work.job.assigned')].channels[?(@.channel == 'push')]"
        put(
            "/v1/notifications/firm-defaults",
            member(UUID.randomUUID(), "partner"),
            """{"settings":[{"eventKey":"work.job.assigned","channel":"push","enabled":false}]}""",
        ).andExpect { status { isOk() } }
        mvc.get("/v1/notifications/preferences") { header("Authorization", member(me)) }.andExpect {
            jsonPath("$grid.enabled") { value(false) }
            jsonPath("$grid.default") { value(false) }
            jsonPath("$grid.source") { value("firm") }
        }
        // in another firm the same account is at the catalogue default
        mvc.get("/v1/notifications/preferences") { header("Authorization", member(me, ws = otherFirm)) }.andExpect {
            jsonPath("$grid.enabled") { value(true) }
            jsonPath("$grid.source") { value("catalogue") }
        }
        put(
            "/v1/notifications/preferences",
            member(me),
            """{"settings":[{"eventKey":"work.job.assigned","channel":"push","enabled":true}]}""",
        ).andExpect {
            jsonPath("$grid.enabled") { value(true) }
            jsonPath("$grid.default") { value(false) }
            jsonPath("$grid.source") { value("own") }
        }
        put(
            "/v1/notifications/preferences",
            member(me),
            """{"settings":[{"eventKey":"work.job.assigned","channel":"push","reset":true}]}""",
        ).andExpect {
            jsonPath("$grid.enabled") { value(false) }
            jsonPath("$grid.source") { value("firm") }
        }
        put("/v1/notifications/preferences", member(me), """{"settings":[{"eventKey":"work.job.assigned","channel":"push"}]}""")
            .andExpect {
                status { isBadRequest() }
                problem("validation_failed", "settings[0].enabled")
            }
    }

    @Test
    fun `the digest is chosen by hour, shown back and refused for an hour that does not exist or while the flag is off`() {
        val me = UUID.randomUUID()
        mvc.get("/v1/notifications/preferences") { header("Authorization", member(me)) }.andExpect {
            jsonPath("$.digest.available") { value(true) }
            jsonPath("$.digest.enabled") { value(false) }
        }
        put("/v1/notifications/preferences", member(me), """{"digest":{"enabled":true,"hour":7}}""").andExpect {
            status { isOk() }
            jsonPath("$.digest.enabled") { value(true) }
            jsonPath("$.digest.hour") { value(7) }
        }
        listOf("""{"enabled":true,"hour":24}""", """{"enabled":true,"hour":-1}""", """{"enabled":true}""").forEach {
            put("/v1/notifications/preferences", member(me), """{"digest":$it}""").andExpect {
                status { isBadRequest() }
                problem("validation_failed", "digest.hour")
            }
        }
        put("/v1/notifications/preferences", member(me), """{"digest":{"enabled":false}}""").andExpect {
            jsonPath("$.digest.enabled") { value(false) }
        }
        flags.off += "notifications.digest"
        mvc.get("/v1/notifications/preferences") { header("Authorization", member(me)) }.andExpect {
            jsonPath("$.digest.available") { value(false) }
        }
        put("/v1/notifications/preferences", member(me), """{"digest":{"enabled":true,"hour":7}}""").andExpect {
            status { isBadRequest() }
            problem("validation_failed", "digest")
        }
    }
}
