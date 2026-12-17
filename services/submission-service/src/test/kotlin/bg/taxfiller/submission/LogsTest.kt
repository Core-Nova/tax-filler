package bg.taxfiller.submission

import bg.taxfiller.security.TestTokens
import ch.qos.logback.classic.Level
import ch.qos.logback.classic.Logger
import ch.qos.logback.classic.spi.ILoggingEvent
import ch.qos.logback.classic.spi.ThrowableProxyUtil
import ch.qos.logback.core.read.ListAppender
import io.kotest.matchers.collections.shouldNotBeEmpty
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.AfterEach
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test
import org.slf4j.LoggerFactory
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.context.annotation.Import
import org.springframework.http.MediaType
import org.springframework.test.context.DynamicPropertyRegistry
import org.springframework.test.context.DynamicPropertySource
import org.springframework.test.web.servlet.MockMvc
import org.springframework.test.web.servlet.get
import org.springframework.test.web.servlet.post
import java.util.UUID

/** Preparing and downloading must leave ids in the logs and nothing of the snapshot, the PDF or the token. */
@SpringBootTest
@AutoConfigureMockMvc
@Import(SubmissionTestBeans::class)
class LogsTest {
    companion object {
        @JvmStatic
        @DynamicPropertySource
        fun database(registry: DynamicPropertyRegistry) {
            registry.add("spring.datasource.url") { SubmissionTestDatabase.url }
            registry.add("spring.flyway.default-schema") { SubmissionTestDatabase.schema }
        }
    }

    @Autowired lateinit var mvc: MockMvc

    @Autowired lateinit var tokens: TestTokens

    @Autowired lateinit var filing: FakeFilingClient

    private val appender = ListAppender<ILoggingEvent>()
    private val root = LoggerFactory.getLogger(Logger.ROOT_LOGGER_NAME) as Logger
    private var previousLevel: Level? = null

    @BeforeEach
    fun capture() {
        filing.reset()
        previousLevel = root.level
        root.level = Level.DEBUG
        appender.start()
        root.addAppender(appender)
    }

    @AfterEach
    fun release() {
        root.detachAppender(appender)
        root.level = previousLevel
    }

    @Test
    fun `no snapshot content, PDF bytes or token reach the logs`() {
        val owner = UUID.randomUUID().toString()
        val token = tokens.user(owner)
        val caseId =
            filing.add(owner) {
                computation = SampleData.appendix10("[${SampleData.attachment("2005", "15")}]")
                declaration = SampleData.declaration()
                parties = SampleData.parties()
            }
        val other = filing.add(owner) { missing = 1 }

        val id =
            mvc
                .post("/v1/preparations") {
                    header("Authorization", "Bearer $token")
                    contentType = MediaType.APPLICATION_JSON
                    content = """{"caseId":"$caseId","caseVersion":3}"""
                }.andReturn()
                .response.contentAsString
                .let { Regex("\"id\":\"([0-9a-f-]{36})\"").find(it)!!.groupValues[1] }
        mvc.get("/v1/preparations/$id/form.pdf") { header("Authorization", "Bearer $token") }.andReturn()
        mvc.get("/v1/preparations?caseId=$caseId") { header("Authorization", "Bearer $token") }.andReturn()
        mvc
            .post("/v1/preparations") {
                header("Authorization", "Bearer $token")
                contentType = MediaType.APPLICATION_JSON
                content = """{"caseId":"$other","caseVersion":3}"""
            }.andReturn()

        // other threads (relay, consumers) may still log: read a copy taken under the appender's own lock
        val events = synchronized(appender) { appender.list.toList() }
        val text =
            events.joinToString("\n") { e ->
                e.formattedMessage + " " + (e.throwableProxy?.let(ThrowableProxyUtil::asString) ?: "") + " " + e.mdcPropertyMap
            }
        events.map { it.formattedMessage }.shouldNotBeEmpty()
        text.contains(id) shouldBe true
        filing.declarationCalls.isNotEmpty() shouldBe true
        filing.partiesCalls.isNotEmpty() shouldBe true
        val children =
            listOf(
                SampleData.FIRST_CHILD_ID,
                SampleData.OTHER_PARENT_ID,
                "Детенце",
                "Образцово",
                SampleData.SPOUSE_EGN,
                "Примерова",
                "Тестоград",
                "ул. Пробна 7",
            )
        children.filter { text.contains(it) } shouldBe emptyList()
        val forbidden = listOf(SampleData.SECRET_VALUE, SampleData.SECRET_LABEL, "12345.50", "12 345,50", "Дължим данък", "%PDF", token)
        forbidden.filter { text.contains(it) } shouldBe emptyList()
    }
}
