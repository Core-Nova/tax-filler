package bg.taxfiller.notification

import bg.taxfiller.notification.client.PushReceipt
import bg.taxfiller.notification.model.DeliveryOutcome
import bg.taxfiller.notification.model.FeatureFlags
import bg.taxfiller.notification.model.Notice
import bg.taxfiller.notification.model.TemplateLocale
import bg.taxfiller.notification.model.TokenCipher
import bg.taxfiller.notification.repository.DeviceTokenRepository
import bg.taxfiller.notification.repository.PushTicketRepository
import bg.taxfiller.notification.service.DeviceTokenService
import bg.taxfiller.notification.service.LinkBuilder
import bg.taxfiller.notification.service.PushReceiptService
import bg.taxfiller.notification.service.channel.PushChannel
import io.kotest.matchers.collections.shouldBeEmpty
import io.kotest.matchers.collections.shouldHaveSize
import io.kotest.matchers.shouldBe
import io.kotest.matchers.string.shouldContain
import io.kotest.matchers.string.shouldNotContain
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.context.annotation.Import
import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.test.context.DynamicPropertyRegistry
import org.springframework.test.context.DynamicPropertySource
import java.time.Duration
import java.time.Instant
import java.util.UUID

/** O06: tickets of accepted pushes, their receipts, `DeviceNotRegistered` and the flag, with fakes and no network. */
@SpringBootTest(properties = ["taxfiller.notification.nats.enabled=false"])
@Import(TestBeans::class, NoticeTestBeans::class)
class PushReceiptTest {
    companion object {
        @JvmStatic
        @DynamicPropertySource
        fun database(registry: DynamicPropertyRegistry) {
            registry.add("spring.datasource.url") { TestDatabase.url }
            registry.add("spring.flyway.default-schema") { TestDatabase.schema }
        }
    }

    @Autowired lateinit var tickets: PushTicketRepository

    @Autowired lateinit var devicesRepo: DeviceTokenRepository

    @Autowired lateinit var devices: DeviceTokenService

    @Autowired lateinit var cipher: TokenCipher

    @Autowired lateinit var push: FakePushSender

    @Autowired lateinit var receipts: FakePushReceipts

    @Autowired lateinit var flags: FakeFlags

    @Autowired lateinit var clock: MutableClock

    @Autowired lateinit var jdbc: JdbcClient

    private val notice = Notice("document.read", "Title", "Body", "/account", TemplateLocale.EN, "Open")

    @BeforeEach
    fun reset() {
        clock.now = Instant.parse("2026-12-09T10:00:00Z")
        flags.on = true
        flags.off.clear()
        receipts.answers.clear()
        receipts.asked.clear()
        push.gone.clear()
        push.sent.clear()
        jdbc.sql("delete from push_ticket").update()
    }

    private fun service() = PushReceiptService(tickets, devicesRepo, receipts, flags, clock)

    private fun channel() = PushChannel(devicesRepo, cipher, push, LinkBuilder("http://localhost", "taxfiller://"), tickets, flags, clock)

    private fun device(account: UUID = UUID.randomUUID()): Pair<UUID, UUID> {
        val token = "ExponentPushToken[receipt${UUID.randomUUID().toString().replace("-", "").take(16)}]"
        return account to devices.register(account, token, "android").device.id
    }

    private fun ticketIds(): List<String> =
        jdbc.sql("select ticket_id from push_ticket order by ticket_id").query(String::class.java).list()

    @Test
    fun `an accepted push stores one ticket per device and no token`() {
        val (account, _) = device()
        device(account)
        (channel().deliver(account, notice) is DeliveryOutcome.Sent) shouldBe true
        ticketIds() shouldHaveSize 2
        jdbc
            .sql("select * from push_ticket")
            .query { rs, _ -> rs.getString("ticket_id") + rs.getString("device_id") }
            .list()
            .joinToString() shouldNotContain "ExponentPushToken"
    }

    @Test
    fun `with notifications dot push off a push is skipped, nothing is sent and no ticket is made`() {
        val (account, _) = device()
        flags.off.add(FeatureFlags.PUSH)
        channel().deliver(account, notice) shouldBe DeliveryOutcome.Skipped("push_off")
        push.sent.shouldBeEmpty()
        ticketIds().shouldBeEmpty()
    }

    @Test
    fun `an ok receipt settles the ticket and keeps the device`() {
        val (account, deviceId) = device()
        tickets.add("t-ok", deviceId, clock.now)
        receipts.answers["t-ok"] = PushReceipt(true)
        clock.now = clock.now.plus(Duration.ofMinutes(20))
        service().runDue() shouldBe 1
        ticketIds().shouldBeEmpty()
        devices.list(account) shouldHaveSize 1
    }

    @Test
    fun `DeviceNotRegistered in a receipt removes the device and its tickets`() {
        val (account, deviceId) = device()
        tickets.add("t-gone", deviceId, clock.now)
        tickets.add("t-gone-2", deviceId, clock.now)
        receipts.answers["t-gone"] = PushReceipt(false, "DeviceNotRegistered")
        clock.now = clock.now.plus(Duration.ofMinutes(20))
        service().runDue()
        devices.list(account).shouldBeEmpty()
        ticketIds().shouldBeEmpty()
    }

    @Test
    fun `another error drops the ticket, keeps the device and logs the code only`() {
        val (account, deviceId) = device()
        tickets.add("t-big", deviceId, clock.now)
        receipts.answers["t-big"] = PushReceipt(false, "MessageTooBig")
        clock.now = clock.now.plus(Duration.ofMinutes(20))
        LogCapture().use { capture ->
            service().runDue()
            capture.text() shouldContain "MessageTooBig"
            capture.text() shouldNotContain "ExponentPushToken"
        }
        ticketIds().shouldBeEmpty()
        devices.list(account) shouldHaveSize 1
    }

    @Test
    fun `a ticket that is too young is not asked about, one without a receipt waits and is dropped after a day`() {
        val (_, deviceId) = device()
        tickets.add("t-wait", deviceId, clock.now)
        service().runDue() shouldBe 0
        receipts.asked.shouldBeEmpty()
        clock.now = clock.now.plus(Duration.ofMinutes(20))
        service().runDue() shouldBe 0
        ticketIds() shouldBe listOf("t-wait")
        clock.now = clock.now.plus(Duration.ofHours(25))
        service().runDue() shouldBe 1
        ticketIds().shouldBeEmpty()
    }

    @Test
    fun `with the flag off the receipts are not read`() {
        val (_, deviceId) = device()
        tickets.add("t-off", deviceId, clock.now)
        clock.now = clock.now.plus(Duration.ofMinutes(20))
        flags.off.add(FeatureFlags.PUSH)
        service().runDue() shouldBe 0
        receipts.asked.shouldBeEmpty()
        ticketIds() shouldBe listOf("t-off")
    }

    @Test
    fun `erasing a device removes its tickets`() {
        val (account, deviceId) = device()
        tickets.add("t-erase", deviceId, clock.now)
        devices.remove(account, deviceId) shouldBe true
        ticketIds().shouldBeEmpty()
    }
}
