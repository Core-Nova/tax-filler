package bg.taxfiller.identity

import bg.taxfiller.identity.service.PhoneCodeNotifier
import ch.qos.logback.classic.Logger
import ch.qos.logback.classic.spi.ILoggingEvent
import ch.qos.logback.core.read.ListAppender
import com.fasterxml.jackson.databind.JsonNode
import io.kotest.matchers.collections.shouldHaveSize
import io.kotest.matchers.shouldBe
import io.kotest.matchers.shouldNotBe
import io.kotest.matchers.string.shouldNotContain
import org.junit.jupiter.api.Test
import org.slf4j.LoggerFactory
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.context.TestConfiguration
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Import
import org.springframework.context.annotation.Primary
import org.springframework.http.MediaType
import org.springframework.test.context.DynamicPropertyRegistry
import org.springframework.test.context.DynamicPropertySource
import org.springframework.test.web.servlet.ResultActionsDsl
import org.springframework.test.web.servlet.delete
import org.springframework.test.web.servlet.get
import org.springframework.test.web.servlet.post
import org.springframework.test.web.servlet.put
import java.time.Duration
import java.util.UUID
import java.util.concurrent.CopyOnWriteArrayList
import java.util.concurrent.atomic.AtomicInteger
import kotlin.random.Random

/** Captures the codes identity-service would have asked notification-service to text (AF21). */
class CapturingPhoneCodes : PhoneCodeNotifier {
    data class Sent(
        val userId: UUID,
        val number: String,
        val code: String,
    )

    val sent = CopyOnWriteArrayList<Sent>()

    override fun sendCode(
        userId: UUID,
        number: String,
        code: String,
    ) {
        sent.add(Sent(userId, number, code))
    }

    fun to(number: String): List<Sent> = sent.filter { it.number == number }

    fun lastFor(userId: UUID): String = sent.last { it.userId == userId }.code
}

@TestConfiguration
class PhoneTestBeans {
    @Bean
    @Primary
    fun capturingPhoneCodes(): CapturingPhoneCodes = CapturingPhoneCodes()
}

/** Numbers of the UK's range for drama (Ofcom, +44 7700 900000 to 900999): obviously not anybody's. */
object SyntheticNumbers {
    private val next = AtomicInteger(Random.nextInt(0, 500))

    // test-quality: synthetic Ofcom drama range, never assigned to a subscriber
    fun next(): String = "+447700900" + (next.getAndIncrement() % 1000).toString().padStart(3, '0')
}

/**
 * AF21 with `identity.phone_number` on: the owner sets a number, it is texted a code (captured), the code verifies it;
 * wrong, malformed, expired, exhausted, reused and another account's codes are refused; the limits per account and per
 * number; the lookup of notification-service only ever gives a verified number; the number never reaches a log.
 */
@Import(PhoneTestBeans::class)
class PhoneNumberTest : IdentityTestBase() {
    companion object {
        @JvmStatic
        @DynamicPropertySource
        fun flagOn(registry: DynamicPropertyRegistry) {
            registry.add("taxfiller.identity.flags.enabled") { "identity.phone_number" }
        }
    }

    @Autowired lateinit var codes: CapturingPhoneCodes

    private data class Person(
        val id: UUID,
        val auth: String,
    )

    private fun person(): Person {
        val (id, email) = createUser()
        return Person(id, "Bearer ${bffTokens(email)["access_token"].asText()}")
    }

    private fun setPhone(
        who: Person,
        number: String,
    ): ResultActionsDsl =
        mvc.put("/v1/users/me/phone") {
            header("Authorization", who.auth)
            contentType = MediaType.APPLICATION_JSON
            content = json.writeValueAsString(mapOf("number" to number))
        }

    private fun confirm(
        who: Person,
        code: String,
    ): ResultActionsDsl =
        mvc.post("/v1/users/me/phone/confirm") {
            header("Authorization", who.auth)
            contentType = MediaType.APPLICATION_JSON
            content = json.writeValueAsString(mapOf("code" to code))
        }

    private fun resend(who: Person): ResultActionsDsl = mvc.post("/v1/users/me/phone/code") { header("Authorization", who.auth) }

    private fun status(who: Person): JsonNode =
        json.readTree(
            mvc
                .get("/v1/users/me/phone") { header("Authorization", who.auth) }
                .andExpect {
                    status { isOk() }
                    header { string("Cache-Control", "no-store") }
                }.andReturn()
                .response.contentAsString,
        )

    private fun lookupPhone(id: UUID): JsonNode {
        val token =
            json
                .readTree(
                    mvc
                        .post("/oauth2/token") {
                            with(
                                org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.httpBasic(
                                    props.clients.notificationService.id,
                                    props.clients.notificationService.secret!!,
                                ),
                            )
                            param("grant_type", "client_credentials")
                            param("scope", "contact-points:read")
                        }.andReturn()
                        .response.contentAsString,
                )["access_token"]
                .asText()
        return json.readTree(
            mvc
                .get("/v1/internal/accounts/$id/contact-points") { header("Authorization", "Bearer $token") }
                .andExpect { status { isOk() } }
                .andReturn()
                .response.contentAsString,
        )["phone"]
    }

    private fun ResultActionsDsl.problem(
        status: Int,
        code: String,
    ) = andExpect {
        status { isEqualTo(status) }
        jsonPath("$.code") { value(code) }
    }

    /** A code for [who] that is not the one sent: the sent one with its last digit changed. */
    private fun wrongCode(who: Person): String {
        val right = codes.lastFor(who.id)
        return right.dropLast(1) + ((right.last().digitToInt() + 1) % 10)
    }

    @Test
    fun `a texted code verifies the number, and only then does the lookup give it`() {
        val me = person()
        val number = SyntheticNumbers.next()
        setPhone(me, number).andExpect {
            status { isAccepted() }
            jsonPath("$.status") { value("code_sent") }
            header { string("Cache-Control", "no-store") }
        }
        codes.to(number) shouldHaveSize 1
        codes.lastFor(me.id).length shouldBe 6
        status(me)["verified"].asBoolean() shouldBe false
        status(me)["codeExpiresAt"].isNull shouldBe false
        lookupPhone(me.id).isNull shouldBe true

        confirm(me, codes.lastFor(me.id)).andExpect {
            status { isOk() }
            jsonPath("$.verified") { value(true) }
            jsonPath("$.number") { value(number) }
        }
        lookupPhone(me.id).asText() shouldBe number
        val stored =
            jdbc
                .sql("select phone_cipher from account_phone where user_id = ?")
                .param(me.id)
                .query(String::class.java)
                .single()
        stored shouldNotBe number
    }

    @Test
    fun `wrong, malformed and expired codes are refused`() {
        val me = person()
        setPhone(me, SyntheticNumbers.next()).andExpect { status { isAccepted() } }
        confirm(me, wrongCode(me)).problem(400, "invalid_code")
        confirm(me, "12ab56").problem(400, "invalid_code")
        clock.advance(Duration.ofMinutes(11))
        confirm(me, codes.lastFor(me.id)).problem(400, "invalid_code")
        status(me)["verified"].asBoolean() shouldBe false
    }

    @Test
    fun `the fifth wrong attempt ends the code, and the right one no longer works`() {
        val me = person()
        setPhone(me, SyntheticNumbers.next()).andExpect { status { isAccepted() } }
        repeat(4) { confirm(me, wrongCode(me)).problem(400, "invalid_code") }
        confirm(me, wrongCode(me)).problem(429, "too_many_attempts")
        confirm(me, codes.lastFor(me.id)).problem(400, "invalid_code")
        jdbc
            .sql("select attempts from phone_verification where user_id = ?")
            .param(me.id)
            .query(Int::class.java)
            .single() shouldBe 5
    }

    @Test
    fun `a code works once`() {
        val me = person()
        setPhone(me, SyntheticNumbers.next()).andExpect { status { isAccepted() } }
        val code = codes.lastFor(me.id)
        confirm(me, code).andExpect { status { isOk() } }
        confirm(me, code).problem(400, "invalid_code")
    }

    @Test
    fun `resends wait a minute, end the older code and stop at five a day`() {
        val me = person()
        setPhone(me, SyntheticNumbers.next()).andExpect { status { isAccepted() } }
        val first = codes.lastFor(me.id)
        resend(me).problem(429, "too_many_requests")
        clock.advance(Duration.ofSeconds(61))
        resend(me).andExpect { status { isAccepted() } }
        if (codes.lastFor(me.id) != first) confirm(me, first).problem(400, "invalid_code")
        repeat(3) {
            clock.advance(Duration.ofSeconds(61))
            resend(me).andExpect { status { isAccepted() } }
        }
        clock.advance(Duration.ofSeconds(61))
        resend(me).problem(429, "too_many_requests")
        codes.sent.filter { it.userId == me.id } shouldHaveSize 5
    }

    @Test
    fun `one number gets at most five codes a day whoever asks, and the answer does not say so`() {
        val number = SyntheticNumbers.next()
        val people = (1..6).map { person() }
        people.forEach { setPhone(it, number).andExpect { status { isAccepted() } } }
        codes.to(number) shouldHaveSize 5
        codes.sent.any { it.userId == people.last().id } shouldBe false
    }

    @Test
    fun `another account can neither use my code nor see my number`() {
        val me = person()
        val other = person()
        val number = SyntheticNumbers.next()
        setPhone(me, number).andExpect { status { isAccepted() } }
        confirm(other, codes.lastFor(me.id)).problem(400, "invalid_code")
        status(other)["number"].isNull shouldBe true
        lookupPhone(other.id).isNull shouldBe true
        confirm(me, codes.lastFor(me.id)).andExpect { status { isOk() } }
    }

    @Test
    fun `changing the number un-verifies it, removing it is always possible, and bad input is refused`() {
        val me = person()
        val number = SyntheticNumbers.next()
        setPhone(me, "0888123456").problem(400, "invalid_phone")
        setPhone(me, "+359 888 123 456").problem(400, "invalid_phone")
        setPhone(me, number).andExpect { status { isAccepted() } }
        confirm(me, codes.lastFor(me.id)).andExpect { status { isOk() } }
        setPhone(me, number).problem(400, "same_phone")
        clock.advance(Duration.ofSeconds(61))
        setPhone(me, SyntheticNumbers.next()).andExpect { status { isAccepted() } }
        status(me)["verified"].asBoolean() shouldBe false
        lookupPhone(me.id).isNull shouldBe true
        mvc.delete("/v1/users/me/phone") { header("Authorization", me.auth) }.andExpect { status { isNoContent() } }
        status(me)["number"].isNull shouldBe true
        mvc.delete("/v1/users/me/phone") { header("Authorization", me.auth) }.andExpect { status { isNoContent() } }
        resend(me).problem(409, "no_pending_phone")
    }

    @Test
    fun `setting a number needs a recent sign-in`() {
        val me = person()
        clock.advance(Duration.ofMinutes(6))
        setPhone(me, SyntheticNumbers.next()).problem(403, "reauthentication_required")
    }

    @Test
    fun `the number is exported to its owner and never logged`() {
        val root = LoggerFactory.getLogger(org.slf4j.Logger.ROOT_LOGGER_NAME) as Logger
        val lines = ListAppender<ILoggingEvent>().also { it.start() }
        root.addAppender(lines)
        val me = person()
        val number = SyntheticNumbers.next()
        try {
            setPhone(me, number).andExpect { status { isAccepted() } }
            confirm(me, codes.lastFor(me.id)).andExpect { status { isOk() } }
            lookupPhone(me.id)
        } finally {
            root.detachAppender(lines)
        }
        lines.list.forEach { it.formattedMessage shouldNotContain number.drop(1) }
        mvc.get("/v1/users/me/export") { header("Authorization", me.auth) }.andExpect {
            status { isOk() }
            jsonPath("$.phone.number") { value(number) }
        }
    }
}

/** AF21 with `identity.phone_number` off (the default): the routes are 404 and the lookup gives no number, even a verified one. */
class PhoneNumberFlagOffTest : IdentityTestBase() {
    @Test
    fun `the phone routes answer 404 and a stored verified number is not given out`() {
        val (id, email) = createUser()
        val auth = "Bearer ${bffTokens(email)["access_token"].asText()}"
        mvc.get("/v1/users/me/phone") { header("Authorization", auth) }.andExpect { status { isNotFound() } }
        mvc
            .put("/v1/users/me/phone") {
                header("Authorization", auth)
                contentType = MediaType.APPLICATION_JSON
                content = json.writeValueAsString(mapOf("number" to SyntheticNumbers.next()))
            }.andExpect { status { isNotFound() } }
        mvc.delete("/v1/users/me/phone") { header("Authorization", auth) }.andExpect { status { isNotFound() } }
        jdbc
            .sql(
                "insert into account_phone (user_id, phone_cipher, verified_at, created_at, updated_at) " +
                    "values (?, 'sealed', now(), now(), now())",
            ).param(id)
            .update()
        val token =
            json
                .readTree(
                    mvc
                        .post("/oauth2/token") {
                            with(
                                org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.httpBasic(
                                    props.clients.notificationService.id,
                                    props.clients.notificationService.secret!!,
                                ),
                            )
                            param("grant_type", "client_credentials")
                            param("scope", "contact-points:read")
                        }.andReturn()
                        .response.contentAsString,
                )["access_token"]
                .asText()
        mvc.get("/v1/internal/accounts/$id/contact-points") { header("Authorization", "Bearer $token") }.andExpect {
            status { isOk() }
            jsonPath("$.phone") { isEmpty() }
        }
    }
}
