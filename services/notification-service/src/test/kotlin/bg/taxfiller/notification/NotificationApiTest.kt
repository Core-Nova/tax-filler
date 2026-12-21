package bg.taxfiller.notification

import bg.taxfiller.notification.model.NoticeCommand
import bg.taxfiller.notification.service.NoticeRequestService
import bg.taxfiller.security.TestTokens
import io.kotest.matchers.string.shouldNotContain
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.context.annotation.Import
import org.springframework.http.MediaType
import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.test.context.DynamicPropertyRegistry
import org.springframework.test.context.DynamicPropertySource
import org.springframework.test.web.servlet.MockMvc
import org.springframework.test.web.servlet.delete
import org.springframework.test.web.servlet.get
import org.springframework.test.web.servlet.post
import org.springframework.test.web.servlet.put
import java.util.UUID

/** AX11: `/v1/notifications/...` for the caller's own preferences, devices and in-app notices. */
@SpringBootTest(properties = ["taxfiller.notification.nats.enabled=false"])
@AutoConfigureMockMvc
@Import(TestBeans::class, NoticeTestBeans::class)
class NotificationApiTest {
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

    @Autowired lateinit var requests: NoticeRequestService

    @Autowired lateinit var jdbc: JdbcClient

    private val firm = UUID.randomUUID().toString()

    @BeforeEach
    fun on() {
        flags.on = true
    }

    private fun member(sub: UUID) = "Bearer ${tokens.member(sub.toString(), firm, listOf("accountant"))}"

    private fun contact(sub: UUID) = "Bearer ${tokens.user(sub.toString())}"

    private fun token(sub: UUID) = "ExponentPushToken[apiTest${sub.toString().replace("-", "").take(16)}]"

    @Test
    fun `preferences start at the catalogue defaults and change per key and channel`() {
        val me = UUID.randomUUID()
        mvc.get("/v1/notifications/preferences") { header("Authorization", member(me)) }.andExpect {
            status { isOk() }
            jsonPath("$.locale") { value("bg") }
            jsonPath("$.timeZone") { value("Europe/Sofia") }
            jsonPath("$.quietHours.enabled") { value(false) }
            jsonPath("$.notifications[?(@.eventKey == 'conversation.mention')].label") { value("Споменаване в коментар") }
            jsonPath("$.notifications[?(@.eventKey == 'conversation.mention')].channels[?(@.channel == 'push')].enabled") { value(true) }
        }
        val change =
            """
            {"locale":"en","quietHours":{"enabled":true,"start":"22:00","end":"07:00"},
             "settings":[{"eventKey":"conversation.mention","channel":"push","enabled":false}]}
            """.trimIndent()
        mvc
            .put("/v1/notifications/preferences") {
                header("Authorization", member(me))
                contentType = MediaType.APPLICATION_JSON
                content = change
            }.andExpect {
                status { isOk() }
                jsonPath("$.locale") { value("en") }
                jsonPath("$.quietHours.start") { value("22:00") }
                jsonPath("$.quietHours.end") { value("07:00") }
                jsonPath("$.notifications[?(@.eventKey == 'conversation.mention')].label") { value("Mentioned in a comment") }
                jsonPath("$.notifications[?(@.eventKey == 'conversation.mention')].channels[?(@.channel == 'push')].enabled") {
                    value(false)
                }
                jsonPath("$.notifications[?(@.eventKey == 'conversation.mention')].channels[?(@.channel == 'push')].default") {
                    value(true)
                }
            }
    }

    @Test
    fun `an unknown key, a channel the key does not allow and bad quiet hours are 400`() {
        val me = UUID.randomUUID()
        listOf(
            """{"settings":[{"eventKey":"no.such_key","channel":"push","enabled":false}]}""" to "settings[0].eventKey",
            """{"settings":[{"eventKey":"conversation.mention","channel":"sms","enabled":true}]}""" to "settings[0].channel",
            """{"settings":[{"eventKey":"conversation.mention","channel":"fax","enabled":true}]}""" to "settings[0].channel",
            """{"quietHours":{"enabled":true,"start":"25:00","end":"07:00"}}""" to "quietHours",
            """{"locale":"de"}""" to "locale",
        ).forEach { (body, field) ->
            mvc
                .put("/v1/notifications/preferences") {
                    header("Authorization", member(me))
                    contentType = MediaType.APPLICATION_JSON
                    content = body
                }.andExpect {
                    status { isBadRequest() }
                    jsonPath("$.code") { value("validation_failed") }
                    jsonPath("$.errors[0].field") { value(field) }
                }
        }
    }

    @Test
    fun `a device is registered, refreshed, listed and removed without the token ever coming back`() {
        val me = UUID.randomUUID()
        val body = """{"token":"${token(me)}","platform":"android"}"""
        val first =
            mvc
                .post("/v1/notifications/devices") {
                    header("Authorization", contact(me))
                    contentType = MediaType.APPLICATION_JSON
                    content = body
                }.andExpect { status { isCreated() } }
                .andReturn()
                .response.contentAsString
        first shouldNotContain "apiTest"
        val id = Regex("\"id\":\"([^\"]+)\"").find(first)!!.groupValues[1]
        mvc
            .post("/v1/notifications/devices") {
                header("Authorization", contact(me))
                contentType = MediaType.APPLICATION_JSON
                content = body
            }.andExpect {
                status { isOk() }
                jsonPath("$.id") { value(id) }
            }
        mvc.get("/v1/notifications/devices") { header("Authorization", contact(me)) }.andExpect {
            jsonPath("$.devices.length()") { value(1) }
            jsonPath("$.devices[0].platform") { value("android") }
        }
        jdbc
            .sql("select token_sealed from device_token where id = ?")
            .param(UUID.fromString(id))
            .query(String::class.java)
            .single() shouldNotContain "apiTest"
        mvc.delete("/v1/notifications/devices/$id") { header("Authorization", contact(UUID.randomUUID())) }.andExpect {
            status { isNotFound() }
        }
        mvc.delete("/v1/notifications/devices/$id") { header("Authorization", contact(me)) }.andExpect { status { isNoContent() } }
        mvc
            .get(
                "/v1/notifications/devices",
            ) { header("Authorization", contact(me)) }
            .andExpect { jsonPath("$.devices.length()") { value(0) } }
    }

    @Test
    fun `a token that is not an Expo push token is 400`() {
        mvc
            .post("/v1/notifications/devices") {
                header("Authorization", contact(UUID.randomUUID()))
                contentType = MediaType.APPLICATION_JSON
                content = """{"token":"not-a-token","platform":"ios"}"""
            }.andExpect {
                status { isBadRequest() }
                jsonPath("$.code") { value("invalid_device_token") }
            }
    }

    @Test
    fun `the inbox lists in-app notices with catalogue text and marks them read`() {
        val me = UUID.randomUUID()
        val job = UUID.randomUUID()
        requests.handle(
            NoticeCommand(
                UUID.randomUUID(),
                UUID.fromString(firm),
                "work.job.assigned",
                listOf(me.toString()),
                mapOf(
                    "jobId" to "$job",
                ),
            ),
        )
        jdbc.sql("update notification_delivery set status = 'sent' where account_id = ? and channel = 'in_app'").param(me).update()
        val id =
            jdbc
                .sql("select id from notification_delivery where account_id = ? and channel = 'in_app'")
                .param(me)
                .query(UUID::class.java)
                .single()
        mvc.get("/v1/notifications/inbox") { header("Authorization", member(me)) }.andExpect {
            status { isOk() }
            jsonPath("$.items.length()") { value(1) }
            jsonPath("$.items[0].title") { value("Имате нова задача") }
            jsonPath("$.items[0].path") { value("/firm/jobs/$job") }
            jsonPath("$.items[0].audience") { value("team") }
            jsonPath("$.items[0].readAt") { doesNotExist() }
        }
        mvc.post("/v1/notifications/inbox/$id/read") { header("Authorization", contact(UUID.randomUUID())) }.andExpect {
            status { isNotFound() }
        }
        mvc.post("/v1/notifications/inbox/$id/read") { header("Authorization", member(me)) }.andExpect { status { isNoContent() } }
        mvc.get("/v1/notifications/inbox") { header("Authorization", member(me)) }.andExpect {
            jsonPath("$.items[0].readAt") { exists() }
        }
    }

    @Test
    fun `a delegate is refused and no token is 401`() {
        val client = UUID.randomUUID()
        val delegated = tokens.delegated(client.toString(), UUID.randomUUID().toString(), setOf("case:read"), setOf(2026))
        mvc.get("/v1/notifications/preferences") { header("Authorization", "Bearer $delegated") }.andExpect {
            status { isForbidden() }
            jsonPath("$.code") { value("owner_in_person_required") }
        }
        mvc.get("/v1/notifications/preferences").andExpect { status { isUnauthorized() } }
    }

    @Test
    fun `with firm notifications off a person's own routes still answer and the firm routes are 404`() {
        flags.on = false
        val me = UUID.randomUUID()
        for (route in listOf("preferences", "devices", "inbox")) {
            mvc.get("/v1/notifications/$route") { header("Authorization", contact(me)) }.andExpect { status { isOk() } }
            mvc.get("/v1/notifications/$route") { header("Authorization", member(me)) }.andExpect { status { isOk() } }
        }
        mvc.get("/v1/notifications/firm-defaults") { header("Authorization", member(me)) }.andExpect { status { isNotFound() } }
        mvc.get("/v1/notifications/controls") { header("Authorization", member(me)) }.andExpect { status { isNotFound() } }
    }
}
