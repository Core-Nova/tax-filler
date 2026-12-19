package bg.taxfiller.notification

import bg.taxfiller.messaging.Event
import bg.taxfiller.notification.client.ContactPoints
import bg.taxfiller.notification.client.ProviderFailureException
import bg.taxfiller.notification.event.NotifyRequestedListener
import bg.taxfiller.notification.event.TextRequestedListener
import bg.taxfiller.notification.model.Channel
import bg.taxfiller.notification.model.ChannelSetting
import bg.taxfiller.notification.model.FeatureFlags
import bg.taxfiller.notification.model.PreferenceChange
import bg.taxfiller.notification.service.PreferenceService
import bg.taxfiller.notification.service.TextCostService
import bg.taxfiller.notification.service.TextPreferenceService
import bg.taxfiller.web.NotFoundException
import com.fasterxml.jackson.databind.ObjectMapper
import io.kotest.assertions.throwables.shouldThrow
import io.kotest.matchers.collections.shouldBeEmpty
import io.kotest.matchers.collections.shouldHaveSize
import io.kotest.matchers.shouldBe
import io.kotest.matchers.string.shouldContain
import io.kotest.matchers.string.shouldNotContain
import org.junit.jupiter.api.AfterEach
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.context.annotation.Import
import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.test.context.DynamicPropertyRegistry
import org.springframework.test.context.DynamicPropertySource
import java.math.BigDecimal
import java.time.Instant
import java.time.YearMonth
import java.util.UUID

/**
 * AF21 on the real database: one text per notice, Viber first for a person who opted in and SMS as the fallback (not
 * opted in, Viber flag off, Viber refused it for good); the fixed text of the text catalogue; a stopped number is never
 * texted until the person opts in again; a cost entry per text with the firm, the parts and the configured price, and
 * nothing of the person; the verification code command.
 */
@SpringBootTest(
    properties = [
        "taxfiller.notification.nats.enabled=false",
        "taxfiller.notification.texts.events-secret=test-text-events-secret",
        "taxfiller.notification.email.address-hash-key=test-address-hash-key",
        "taxfiller.notification.texts.price-sms=0.0450",
        "taxfiller.notification.texts.price-viber=0.0300",
        "taxfiller.notification.texts.currency=EUR",
    ],
)
@AutoConfigureMockMvc
@Import(TestBeans::class, NoticeTestBeans::class)
class TextFallbackTest {
    companion object {
        @JvmStatic
        @DynamicPropertySource
        fun database(registry: DynamicPropertyRegistry) {
            registry.add("spring.datasource.url") { TestDatabase.url }
            registry.add("spring.flyway.default-schema") { TestDatabase.schema }
        }

        // test-quality: synthetic numbers of an unassigned Bulgarian block, never a subscriber
        const val PHONE = "+359000000051"
        const val OTHER_PHONE = "+359000000052"
        const val KEY = "work.request.reminder"
    }

    @Autowired lateinit var listener: NotifyRequestedListener

    @Autowired lateinit var commands: TextRequestedListener

    @Autowired lateinit var preferences: PreferenceService

    @Autowired lateinit var texts: TextPreferenceService

    @Autowired lateinit var costs: TextCostService

    @Autowired lateinit var clock: MutableClock

    @Autowired lateinit var directory: FakeDirectory

    @Autowired lateinit var sms: FakeSmsSender

    @Autowired lateinit var viber: FakeViberSender

    @Autowired lateinit var flags: FakeFlags

    @Autowired lateinit var jdbc: JdbcClient

    @Autowired lateinit var json: ObjectMapper

    private val firm = UUID.randomUUID()

    @BeforeEach
    fun reset() {
        clock.now = Instant.parse("2026-12-09T10:00:00Z")
        flags.on = true
        flags.off.clear()
        sms.failuresLeft.set(0)
        viber.failuresLeft.set(0)
        sms.sent.clear()
        viber.sent.clear()
        jdbc.sql("delete from text_stop").update()
    }

    @AfterEach
    fun drain() {
        flags.off.clear()
        jdbc.sql("update notification_delivery set status = 'skipped' where status in ('scheduled', 'retrying', 'sending')").update()
    }

    /** A contact with both text channels on for the reminder, opted in to Viber when [viberOptIn]. */
    private fun contact(
        viberOptIn: Boolean,
        phone: String = PHONE,
    ): UUID {
        val id = UUID.randomUUID()
        directory.points[id] = ContactPoints(null, phone)
        if (viberOptIn) texts.update(id, true, null)
        preferences.update(
            id,
            PreferenceChange(
                null,
                false,
                null,
                listOf(
                    ChannelSetting(KEY, Channel.SMS, true),
                    ChannelSetting(KEY, Channel.VIBER, true),
                    ChannelSetting(KEY, Channel.EMAIL, false),
                    ChannelSetting(KEY, Channel.PUSH, false),
                ),
            ),
        )
        return id
    }

    private fun send(recipient: UUID): UUID {
        val eventId = UUID.randomUUID()
        val payload =
            mapOf(
                "eventId" to eventId.toString(),
                "occurredAt" to clock.now.toString(),
                "firmId" to firm.toString(),
                "actorId" to null,
                "eventKey" to KEY,
                "recipientIds" to listOf(recipient.toString()),
                "refs" to mapOf("requestId" to UUID.randomUUID().toString(), "clientId" to UUID.randomUUID().toString()),
            )
        listener.onEvent(Event("notify.requested", json.writeValueAsBytes(payload), eventId.toString(), 1))
        return eventId
    }

    private fun rows(event: UUID): Map<String, Pair<String, String?>> =
        jdbc
            .sql("select channel, status, failure from notification_delivery where event_id = ?")
            .param(event)
            .query { rs, _ -> rs.getString(1) to (rs.getString(2) to rs.getString(3)) }
            .list()
            .toMap()

    @Test
    fun `with both text cells on only one delivery is made, and it goes by Viber for a person who opted in`() {
        val event = send(contact(viberOptIn = true))
        ("sms" in rows(event).keys) shouldBe false
        rows(event).getValue("viber").first shouldBe "sent"
        viber.sent shouldHaveSize 1
        sms.sent.shouldBeEmpty()
    }

    @Test
    fun `SMS is the fallback when the person did not opt in, the Viber flag is off, or Viber refuses the message`() {
        send(contact(viberOptIn = false))
        sms.sent shouldHaveSize 1
        flags.off += FeatureFlags.VIBER
        send(contact(viberOptIn = true))
        sms.sent shouldHaveSize 2
        flags.off.clear()
        viber.failuresLeft.set(1)
        viber.failure = ProviderFailureException("http_400", false)
        val event = send(contact(viberOptIn = true))
        rows(event).getValue("viber").first shouldBe "sent"
        sms.sent shouldHaveSize 3
        viber.sent.shouldBeEmpty()
    }

    @Test
    fun `a retryable Viber failure is retried as Viber, not sent by SMS`() {
        viber.failuresLeft.set(1)
        viber.failure = ProviderFailureException("http_503", true)
        val event = send(contact(viberOptIn = true))
        rows(event).getValue("viber").first shouldBe "retrying"
        sms.sent.shouldBeEmpty()
    }

    @Test
    fun `the text is the fixed template with the link, never the notice's own words`() {
        send(contact(viberOptIn = false))
        val text = sms.sent.single().text
        text shouldContain "Ново съобщение от вашия счетоводител: http"
        text shouldNotContain PHONE
    }

    @Test
    fun `a stopped number is not texted until the person opts in again`() {
        val person = contact(viberOptIn = false)
        texts.update(person, null, true).stopped shouldBe true
        val event = send(person)
        rows(event).getValue("viber") shouldBe ("skipped" to "stopped")
        sms.sent.shouldBeEmpty()
        texts.update(person, null, false).stopped shouldBe false
        send(person)
        sms.sent shouldHaveSize 1
    }

    @Test
    fun `stopping without a verified number is refused`() {
        val id = UUID.randomUUID()
        shouldThrow<bg.taxfiller.web.ConflictException> { texts.update(id, null, true) }
        texts.view(id).hasPhone shouldBe false
    }

    @Test
    fun `each text records its cost for the firm, without the person, the number or the text`() {
        send(contact(viberOptIn = false))
        send(contact(viberOptIn = true, phone = OTHER_PHONE))
        val columns =
            jdbc
                .sql(
                    "select column_name from information_schema.columns " +
                        "where table_name = 'text_cost' and table_schema = current_schema()",
                ).query(String::class.java)
                .list()
                .toSet()
        columns shouldBe setOf("id", "firm_id", "channel", "segments", "unit_price", "amount", "currency", "created_at")
        val summary = costs.summary(firm, YearMonth.of(2026, 12))
        val byChannel = summary.lines.associateBy { it.channel }
        byChannel.getValue(Channel.SMS).messages shouldBe 1
        byChannel.getValue(Channel.SMS).amount shouldBe BigDecimal("0.0450").multiply(BigDecimal(byChannel.getValue(Channel.SMS).segments))
        byChannel.getValue(Channel.VIBER).amount shouldBe BigDecimal("0.0300")
        byChannel.getValue(Channel.VIBER).currency shouldBe "EUR"
        flags.off += FeatureFlags.NOTIFICATIONS
        shouldThrow<NotFoundException> { costs.summary(firm, null) }
    }

    private fun command(
        template: String,
        params: Map<String, String>,
    ): Event {
        val body =
            mapOf(
                "messageId" to "msg-" + UUID.randomUUID(),
                "template" to template,
                "locale" to "en",
                "recipient" to mapOf("userId" to UUID.randomUUID().toString(), "phone" to PHONE),
                "params" to params,
                "reason" to "phone.verification",
            )
        return Event("notify.sms.requested", json.writeValueAsBytes(body), "m", 1)
    }

    private fun personalCosts(): Int = jdbc.sql("select count(*) from text_cost where firm_id is null").query(Int::class.java).single()

    @Test
    fun `the verification code command texts the code alone, and only what the text catalogue allows`() {
        val before = personalCosts()
        commands.onEvent(command("verify_phone", mapOf("code" to "123456")))
        sms.sent.single().text shouldBe "Your TaxFiller code is 123456. Do not share it with anyone."
        commands.onEvent(command("notice", mapOf("link" to "https://example.test/x")))
        commands.onEvent(command("verify_phone", mapOf("code" to "12ab56")))
        commands.onEvent(command("verify_phone", mapOf("code" to "123456", "name" to "x")))
        sms.sent shouldHaveSize 1
        flags.off += FeatureFlags.SMS
        commands.onEvent(command("verify_phone", mapOf("code" to "654321")))
        sms.sent shouldHaveSize 1
        personalCosts() shouldBe before + 1
    }
}
