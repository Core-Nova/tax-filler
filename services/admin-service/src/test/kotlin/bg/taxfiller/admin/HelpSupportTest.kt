package bg.taxfiller.admin

import bg.taxfiller.admin.config.OpenFeatureSupportFlags
import bg.taxfiller.admin.event.UserDeletedListener
import bg.taxfiller.admin.service.SupportFlags
import bg.taxfiller.flags.model.FlagRule
import bg.taxfiller.flags.model.FlagSnapshot
import bg.taxfiller.flags.model.FlagState
import bg.taxfiller.flags.provider.TaxfillerFlagProvider
import bg.taxfiller.flags.registry.FlagRegistry
import bg.taxfiller.flags.store.FlagSnapshotStore
import bg.taxfiller.messaging.ErasureEvents
import bg.taxfiller.messaging.Event
import bg.taxfiller.security.Role
import bg.taxfiller.security.TestTokens
import com.fasterxml.jackson.databind.ObjectMapper
import io.kotest.matchers.shouldBe
import io.kotest.matchers.string.shouldNotContain
import org.hamcrest.Matchers.hasSize
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.extension.ExtendWith
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.boot.test.system.CapturedOutput
import org.springframework.boot.test.system.OutputCaptureExtension
import org.springframework.context.annotation.Import
import org.springframework.http.MediaType
import org.springframework.jdbc.core.JdbcTemplate
import org.springframework.test.context.DynamicPropertyRegistry
import org.springframework.test.context.DynamicPropertySource
import org.springframework.test.web.servlet.MockMvc
import org.springframework.test.web.servlet.ResultActionsDsl
import org.springframework.test.web.servlet.get
import org.springframework.test.web.servlet.post
import org.springframework.test.web.servlet.put
import java.util.UUID

/** The flag client reads `support.help_center` from the snapshot: off by default, on with an override. */
class SupportFlagsTest {
    private val registry = FlagRegistry.fromClasspath()

    private fun flags(rule: FlagRule?): SupportFlags {
        val snapshot =
            FlagSnapshot(
                "dev",
                1,
                registry.definitions.map {
                    FlagState(
                        it,
                        if (it.key ==
                            SupportFlags.HELP_CENTER
                        ) {
                            rule
                        } else {
                            null
                        },
                    )
                },
            )
        val store = FlagSnapshotStore(registry, { snapshot }, "dev")
        store.refresh()
        return OpenFeatureSupportFlags(TaxfillerFlagProvider(store))
    }

    @Test
    fun `the flag is in the registry, off by default and on when switched on for everyone`() {
        (registry.find(SupportFlags.HELP_CENTER) != null) shouldBe true
        flags(null).helpCenterOn() shouldBe false
        flags(FlagRule(everyone = true)).helpCenterOn() shouldBe true
    }
}

/** OP08 end to end over MockMvc: help articles, the support inbox, who may do what, and the flag gate. */
@SpringBootTest(properties = ["taxfiller.admin.nats.enabled=false"])
@AutoConfigureMockMvc
@Import(TestBeans::class)
@ExtendWith(OutputCaptureExtension::class)
class HelpSupportApiTest {
    companion object {
        @JvmStatic
        @DynamicPropertySource
        fun database(registry: DynamicPropertyRegistry) = databaseProperties(registry)

        // synthetic texts; the log test checks that neither appears in the output
        const val SECRET_MESSAGE = "Synthetic request text 7f3a, please help with my login"
        const val SECRET_REPLY = "Synthetic reply text 9c1d, try resetting the password"
    }

    @Autowired lateinit var mvc: MockMvc

    @Autowired lateinit var tokens: TestTokens

    @Autowired lateinit var jdbc: JdbcTemplate

    @Autowired lateinit var store: FlagSnapshotStore

    @Autowired lateinit var json: ObjectMapper

    @Autowired lateinit var userDeleted: UserDeletedListener

    private val admin get() = tokens.user("admin-1", setOf(Role.TAX_USER, Role.ADMIN))
    private val support get() = tokens.user("support-1", setOf(Role.SUPPORT))
    private val analyst get() = tokens.user("analyst-1", setOf(Role.ANALYST))
    private val alice get() = tokens.user("user-alice")
    private val bob get() = tokens.user("user-bob")

    @BeforeEach
    fun clean() {
        jdbc.update("delete from support_reply")
        jdbc.update("delete from support_request")
        jdbc.update("delete from help_article")
        switch(true)
    }

    private fun switch(on: Boolean) {
        jdbc.update("delete from flag_value where flag_key = ?", SupportFlags.HELP_CENTER)
        if (on) {
            mvc
                .put("/v1/admin/flags/${SupportFlags.HELP_CENTER}") {
                    header("Authorization", "Bearer $admin")
                    contentType = MediaType.APPLICATION_JSON
                    content = """{"everyone":true}"""
                }.andExpect { status { isNoContent() } }
        }
        store.refresh() shouldBe true
    }

    private fun get(
        path: String,
        token: String,
    ): ResultActionsDsl = mvc.get(path) { header("Authorization", "Bearer $token") }

    private fun post(
        path: String,
        token: String,
        body: String? = null,
    ): ResultActionsDsl =
        mvc.post(path) {
            header("Authorization", "Bearer $token")
            if (body != null) {
                contentType = MediaType.APPLICATION_JSON
                content = body
            }
        }

    private fun createArticle(
        slug: String = "upload-a-document",
        language: String = "bg",
        title: String = "Как да кача документ",
    ): String {
        val body = """{"slug":"$slug","language":"$language","category":"documents","title":"$title","body":"Първи ред.\n\nВтори ред."}"""
        val answer = post("/v1/admin/help/articles", admin, body).andExpect { status { isCreated() } }.andReturn()
        return json.readTree(answer.response.contentAsString)["id"].asText()
    }

    private fun createRequest(token: String = alice): String {
        val body = """{"category":"account","message":"$SECRET_MESSAGE"}"""
        val answer = post("/v1/support/requests", token, body).andExpect { status { isCreated() } }.andReturn()
        return json.readTree(answer.response.contentAsString)["id"].asText()
    }

    @Test
    fun `while the flag is off every help and support route is 404, even for an admin`() {
        switch(false)
        get("/v1/help/articles", alice).andExpect { status { isNotFound() } }
        get("/v1/support/requests", alice).andExpect { status { isNotFound() } }
        post("/v1/support/requests", alice, """{"category":"account","message":"x"}""").andExpect { status { isNotFound() } }
        get("/v1/admin/help/articles", admin).andExpect { status { isNotFound() } }
        get("/v1/admin/support/requests", admin).andExpect { status { isNotFound() } }
    }

    @Test
    fun `a draft is invisible in the app until published, in its own language only, and gone again when unpublished`() {
        val id = createArticle()
        get("/v1/help/articles?lang=bg", alice).andExpect { jsonPath("$.articles", hasSize<Any>(0)) }

        post("/v1/admin/help/articles/$id/publish", admin).andExpect { jsonPath("$.status") { value("published") } }
        get("/v1/help/articles?lang=bg", alice).andExpect {
            status { isOk() }
            jsonPath("$.articles", hasSize<Any>(1))
            jsonPath("$.articles[0].slug") { value("upload-a-document") }
            jsonPath("$.articles[0].body") { doesNotExist() }
        }
        get("/v1/help/articles?lang=en", alice).andExpect { jsonPath("$.articles", hasSize<Any>(0)) }
        get("/v1/help/articles/upload-a-document?lang=bg", alice).andExpect {
            status { isOk() }
            jsonPath("$.body") { value("Първи ред.\n\nВтори ред.") }
        }
        get("/v1/help/articles/upload-a-document?lang=en", alice).andExpect {
            status { isNotFound() }
            jsonPath("$.code") { value("article_not_found") }
        }

        post("/v1/admin/help/articles/$id/unpublish", admin).andExpect { jsonPath("$.status") { value("draft") } }
        get("/v1/help/articles/upload-a-document", alice).andExpect { status { isNotFound() } }
    }

    @Test
    fun `the search matches words of the title, case ignored, and an unknown language is 400`() {
        listOf(createArticle("upload-a-document"), createArticle("change-password", title = "Смяна на ПАРОЛА")).forEach {
            post("/v1/admin/help/articles/$it/publish", admin).andExpect { status { isOk() } }
        }
        get("/v1/help/articles?q=парола", alice).andExpect {
            jsonPath("$.articles", hasSize<Any>(1))
            jsonPath("$.articles[0].slug") { value("change-password") }
        }
        get("/v1/help/articles?lang=de", alice).andExpect {
            status { isBadRequest() }
            jsonPath("$.code") { value("invalid_language") }
        }
    }

    @Test
    fun `staff edit an article, the slug and language must be valid and unique`() {
        val id = createArticle()
        mvc
            .put("/v1/admin/help/articles/$id") {
                header("Authorization", "Bearer $admin")
                contentType = MediaType.APPLICATION_JSON
                content = """{"category":"documents","title":"Нов заглавен ред","body":"Нов текст"}"""
            }.andExpect {
                status { isOk() }
                jsonPath("$.title") { value("Нов заглавен ред") }
                jsonPath("$.slug") { value("upload-a-document") }
            }
        post("/v1/admin/help/articles", admin, """{"slug":"Bad Slug","language":"bg","category":"x","title":"t","body":"b"}""")
            .andExpect { jsonPath("$.code") { value("invalid_slug") } }
        post("/v1/admin/help/articles", admin, """{"slug":"upload-a-document","language":"bg","category":"x","title":"t","body":"b"}""")
            .andExpect {
                status { isConflict() }
                jsonPath("$.code") { value("article_exists") }
            }
        get("/v1/admin/help/articles", admin).andExpect { jsonPath("$.articles", hasSize<Any>(1)) }
        get("/v1/admin/help/articles/00000000-0000-0000-0000-000000000000", admin).andExpect {
            status { isNotFound() }
            jsonPath("$.code") { value("article_not_found") }
        }
    }

    @Test
    fun `roles without the permission are refused - support, analyst and a person cannot edit articles`() {
        val body = """{"slug":"a","language":"bg","category":"x","title":"t","body":"b"}"""
        post("/v1/admin/help/articles", support, body).andExpect { status { isForbidden() } }
        post("/v1/admin/help/articles", analyst, body).andExpect { status { isForbidden() } }
        post("/v1/admin/help/articles", alice, body).andExpect {
            status { isForbidden() }
            jsonPath("$.code") { value("staff_role_required") }
        }
        get("/v1/admin/support/requests", analyst).andExpect { status { isForbidden() } }
        get("/v1/admin/support/requests", alice).andExpect { status { isForbidden() } }
        mvc.get("/v1/help/articles").andExpect { status { isUnauthorized() } }
    }

    @Test
    fun `another person cannot read my request and does not see it in their list`() {
        val id = createRequest(alice)
        get("/v1/support/requests/$id", bob).andExpect {
            status { isNotFound() }
            jsonPath("$.code") { value("request_not_found") }
        }
        get("/v1/support/requests", bob).andExpect { jsonPath("$.requests", hasSize<Any>(0)) }
        get("/v1/support/requests/$id", alice).andExpect {
            status { isOk() }
            jsonPath("$.status") { value("open") }
        }
        // a delegated token (an accountant acting for alice) is not alice in person
        val delegated = tokens.delegated("user-alice", "acc-1", setOf("case:read"), setOf(2026))
        get("/v1/support/requests", delegated).andExpect { status { isForbidden() } }
    }

    @Test
    fun `support answers and closes, the person sees the answer without who wrote it`(output: CapturedOutput) {
        val id = createRequest()
        get("/v1/admin/support/requests", support).andExpect {
            status { isOk() }
            jsonPath("$.requests", hasSize<Any>(1))
            jsonPath("$.requests[0].userId") { value("user-alice") }
            jsonPath("$.requests[0].message") { doesNotExist() }
        }
        post("/v1/admin/support/requests/$id/replies", support, """{"message":"$SECRET_REPLY"}""").andExpect {
            status { isOk() }
            jsonPath("$.status") { value("answered") }
            jsonPath("$.replies[0].authorId") { value("support-1") }
        }
        get("/v1/support/requests", alice).andExpect {
            jsonPath("$.requests[0].status") { value("answered") }
            jsonPath("$.requests[0].replies[0].message") { value(SECRET_REPLY) }
            jsonPath("$.requests[0].replies[0].authorId") { doesNotExist() }
        }
        post("/v1/admin/support/requests/$id/close", admin).andExpect { jsonPath("$.status") { value("closed") } }
        post("/v1/admin/support/requests/$id/replies", support, """{"message":"again"}""").andExpect {
            status { isConflict() }
            jsonPath("$.code") { value("request_closed") }
        }
        get("/v1/admin/support/requests?status=closed", support).andExpect { jsonPath("$.requests", hasSize<Any>(1)) }
        output.all shouldNotContain SECRET_MESSAGE
        output.all shouldNotContain SECRET_REPLY
    }

    @Test
    fun `a request needs a known category and a message, and at most five may be open`() {
        post("/v1/support/requests", alice, """{"category":"tax-advice","message":"x"}""").andExpect {
            status { isBadRequest() }
            jsonPath("$.code") { value("invalid_category") }
        }
        post("/v1/support/requests", alice, """{"category":"other","message":"   "}""").andExpect {
            jsonPath("$.code") { value("invalid_message") }
        }
        repeat(5) { createRequest() }
        post("/v1/support/requests", alice, """{"category":"other","message":"one more"}""").andExpect {
            status { isConflict() }
            jsonPath("$.code") { value("too_many_open_requests") }
        }
        get("/v1/admin/support/requests?status=pending", support).andExpect { jsonPath("$.code") { value("invalid_status") } }
    }

    @Test
    fun `a staff decision on one request names the person who sent it, and an unknown request is 404`() {
        val id = createRequest()
        jdbc.update("delete from outbox_event")
        get("/v1/admin/support/requests/$id", support).andExpect { status { isOk() } }
        val rows =
            jdbc.queryForList(
                "select payload->>'resourceType' || ' ' || coalesce(payload->>'owner', '-') || ' ' || (payload->>'result') " +
                    "from outbox_event where subject = 'audit.decision.v1' and payload->>'permission' = 'support.inbox'",
                String::class.java,
            )
        rows shouldBe listOf("support-request user-alice allow")
        get("/v1/admin/support/requests/${UUID.randomUUID()}", support).andExpect {
            status { isNotFound() }
            jsonPath("$.code") { value("request_not_found") }
        }
        post("/v1/admin/support/requests/not-an-id/close", support).andExpect { status { isNotFound() } }
    }

    @Test
    fun `after user deleted the person's requests and replies are gone, another person's remain, and again changes nothing`() {
        // synthetic account ids: the owner is the token sub, which is a UUID for real accounts
        val deleted = UUID.fromString("00000000-0000-4000-8000-00000000d001")
        val kept = UUID.fromString("00000000-0000-4000-8000-00000000d002")
        val gone = createRequest(tokens.user(deleted.toString()))
        createRequest(tokens.user(kept.toString()))
        post("/v1/admin/support/requests/$gone/replies", support, """{"message":"$SECRET_REPLY"}""").andExpect { status { isOk() } }

        val event = """{"eventId":"${UUID.randomUUID()}","occurredAt":"2026-12-19T10:00:00Z","userId":"$deleted"}"""
        repeat(2) { userDeleted.onEvent(Event(ErasureEvents.USER_DELETED, event.toByteArray(), null, it + 1L)) }

        jdbc.queryForList("select owner_id from support_request", String::class.java) shouldBe listOf(kept.toString())
        jdbc.queryForObject("select count(*) from support_reply", Int::class.java) shouldBe 0
        get("/v1/support/requests", tokens.user(deleted.toString())).andExpect { jsonPath("$.requests", hasSize<Any>(0)) }
    }
}
