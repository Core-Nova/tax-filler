package bg.taxfiller.notification

import bg.taxfiller.messaging.Event
import bg.taxfiller.notification.client.ContactPoints
import bg.taxfiller.notification.crypto.HmacAddressHasher
import bg.taxfiller.notification.event.NotifyRequestedListener
import bg.taxfiller.notification.model.DigestChange
import bg.taxfiller.notification.model.EmailCategory
import bg.taxfiller.notification.model.Mute
import bg.taxfiller.notification.model.MuteKind
import bg.taxfiller.notification.model.PreferenceChange
import bg.taxfiller.notification.service.ControlsService
import bg.taxfiller.notification.service.DeliveryService
import bg.taxfiller.notification.service.DigestService
import bg.taxfiller.notification.service.PreferenceService
import com.fasterxml.jackson.databind.ObjectMapper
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
import java.time.Instant
import java.time.LocalDate
import java.util.UUID
import java.util.concurrent.CountDownLatch
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit

private const val HASH_KEY = "digest-test-hash-key-0123456789abcdef"

/**
 * AF20: the daily digest. Non-urgent e-mail of an account with a digest is held; once a day from the chosen hour
 * (Europe/Sofia, by the injected clock) one e-mail with a count per kind and a link goes out. Nothing is sent when
 * nothing is waiting, two sweeps at once send one mail, a failed send is retried, the days of the clock changes give
 * one digest each, and the suppression list and the unsubscribe choice apply as to any other e-mail.
 */
@SpringBootTest(
    properties = [
        "taxfiller.notification.nats.enabled=false",
        "taxfiller.notification.email.address-hash-key=$HASH_KEY",
    ],
)
@Import(TestBeans::class, NoticeTestBeans::class)
class DailyDigestTest {
    companion object {
        @JvmStatic
        @DynamicPropertySource
        fun database(registry: DynamicPropertyRegistry) {
            registry.add("spring.datasource.url") { TestDatabase.url }
            registry.add("spring.flyway.default-schema") { TestDatabase.schema }
        }
    }

    @Autowired lateinit var listener: NotifyRequestedListener

    @Autowired lateinit var digest: DigestService

    @Autowired lateinit var deliveries: DeliveryService

    @Autowired lateinit var preferences: PreferenceService

    @Autowired lateinit var controls: ControlsService

    @Autowired lateinit var clock: MutableClock

    @Autowired lateinit var directory: FakeDirectory

    @Autowired lateinit var email: CapturingEmailSender

    @Autowired lateinit var flags: FakeFlags

    @Autowired lateinit var jdbc: JdbcClient

    @Autowired lateinit var json: ObjectMapper

    private val firm = UUID.randomUUID()

    @BeforeEach
    fun reset() {
        flags.on = true
        email.failuresLeft.set(0)
        clock.now = Instant.parse("2026-12-09T10:00:00Z") // 12:00 in Sofia
        jdbc.sql("delete from notification_digest").update()
        jdbc
            .sql(
                "update notification_delivery set status = 'skipped' where status in ('held', 'scheduled', 'retrying', 'sending')",
            ).update()
    }

    private fun account(
        hour: Int? = 8,
        address: Boolean = true,
    ): UUID {
        val id = UUID.randomUUID()
        if (address) directory.points[id] = ContactPoints("digest-${id.toString().take(8)}@example.test", null)
        if (hour != null) {
            preferences.update(id, PreferenceChange(null, false, null, emptyList(), digest = DigestChange(true, hour)))
        }
        return id
    }

    private fun addressOf(id: UUID) = directory.points.getValue(id).email!!

    private fun send(
        key: String,
        recipient: UUID,
        refs: Map<String, String> = mapOf("jobId" to UUID.randomUUID().toString()),
        from: UUID = firm,
    ): UUID {
        val eventId = UUID.randomUUID()
        val payload =
            mapOf(
                "eventId" to eventId.toString(),
                "firmId" to from.toString(),
                "eventKey" to key,
                "recipientIds" to listOf(recipient.toString()),
                "refs" to refs,
            )
        listener.onEvent(Event("notify.requested", json.writeValueAsBytes(payload), eventId.toString(), 1))
        return eventId
    }

    private fun statuses(account: UUID): Map<String, Int> =
        jdbc
            .sql("select status, count(*) from notification_delivery where account_id = ? and channel = 'email' group by status")
            .param(account)
            .query { rs, _ -> rs.getString(1) to rs.getInt(2) }
            .list()
            .toMap()

    private fun at(instant: String): Int {
        clock.now = Instant.parse(instant)
        return digest.runDue()
    }

    private fun lastDay(account: UUID): LocalDate? =
        jdbc
            .sql("select last_day from notification_digest where account_id = ?")
            .param(account)
            .query { rs, _ -> rs.getDate(1)?.toLocalDate() }
            .list()
            .single()

    @Test
    fun `non-urgent e-mail is held, the digest comes once at the chosen hour with counts and a link only`() {
        val me = account(hour = 8)
        send("work.job.assigned", me)
        send("work.job.assigned", me)
        send("work.approval.answered", me, mapOf("approvalId" to UUID.randomUUID().toString()))
        statuses(me) shouldBe mapOf("held" to 3)
        email.to(addressOf(me)).shouldBeEmpty()

        at("2026-12-10T05:59:00Z") shouldBe 0 // 07:59 in Sofia
        email.to(addressOf(me)).shouldBeEmpty()
        at("2026-12-10T06:00:00Z") shouldBe 1 // 08:00
        val mail = email.to(addressOf(me)).single()
        mail.category shouldBe EmailCategory.DIGEST
        mail.subject shouldBe "Дневен преглед на известията ти"
        mail.text shouldContain "- Възложена ви е задача: 2"
        mail.text shouldContain "- Клиент отговори на одобрение: 1"
        mail.text shouldContain "http://localhost:8082/firm/today"
        mail.html shouldContain "<strong>2</strong>"
        statuses(me) shouldBe mapOf("sent" to 3)
        lastDay(me) shouldBe LocalDate.of(2026, 12, 10)

        // once a day: a second sweep, even with new mail waiting from before the hour, sends nothing more
        at("2026-12-10T06:01:00Z") shouldBe 0
        email.to(addressOf(me)) shouldHaveSize 1
    }

    @Test
    fun `the digest says nothing about people, amounts, ids or what a message said`() {
        val me = account()
        send("work.job.assigned", me, mapOf("jobId" to UUID.randomUUID().toString(), "clientId" to UUID.randomUUID().toString()))
        at("2026-12-10T06:00:00Z") shouldBe 1
        val mail = email.to(addressOf(me)).single()
        val uuid = Regex("[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}")
        listOf(mail.html, mail.text, mail.subject).forEach {
            uuid.containsMatchIn(it) shouldBe false
            it shouldNotContain me.toString()
        }
        mail.html shouldNotContain addressOf(me)
    }

    @Test
    fun `an urgent notice is not held, a push and the in-app notice are not either`() {
        val me = account()
        send("billing.invoice.overdue", me, mapOf("invoiceId" to UUID.randomUUID().toString(), "clientId" to UUID.randomUUID().toString()))
        email.to(addressOf(me)) shouldHaveSize 1
        statuses(me) shouldBe mapOf("sent" to 1)
        send("work.job.assigned", me)
        jdbc
            .sql("select count(*) from notification_delivery where account_id = ? and channel = 'in_app' and status = 'sent'")
            .param(me)
            .query(Int::class.java)
            .single() shouldBe 2
    }

    @Test
    fun `an account without a digest gets its e-mail at once`() {
        val me = account(hour = null)
        send("work.job.assigned", me)
        email.to(addressOf(me)) shouldHaveSize 1
    }

    @Test
    fun `nothing is sent and nothing claimed when nothing is waiting`() {
        val me = account(hour = 8)
        at("2026-12-10T06:00:00Z") shouldBe 0
        email.to(addressOf(me)).shouldBeEmpty()
        lastDay(me) shouldBe null
    }

    @Test
    fun `e-mail that arrives after the hour waits for the next day`() {
        val me = account(hour = 8)
        clock.now = Instant.parse("2026-12-10T07:00:00Z") // 09:00, after today's digest time
        send("work.job.assigned", me)
        at("2026-12-10T07:30:00Z") shouldBe 0
        at("2026-12-10T23:00:00Z") shouldBe 0
        email.to(addressOf(me)).shouldBeEmpty()
        at("2026-12-11T06:00:00Z") shouldBe 1
        email.to(addressOf(me)) shouldHaveSize 1
    }

    @Test
    fun `two sweeps at the same time send one digest`() {
        val me = account(hour = 8)
        repeat(3) { send("work.job.assigned", me) }
        clock.now = Instant.parse("2026-12-10T06:00:00Z")
        val pool = Executors.newFixedThreadPool(8)
        val start = CountDownLatch(1)
        val results =
            (1..8).map {
                pool.submit<Int> {
                    start.await()
                    digest.runDue()
                }
            }
        start.countDown()
        results.sumOf { it.get(30, TimeUnit.SECONDS) } shouldBe 1
        pool.shutdown()
        email.to(addressOf(me)) shouldHaveSize 1
    }

    @Test
    fun `a failed send gives the day back and the next sweep sends it`() {
        val me = account(hour = 8)
        send("work.job.assigned", me)
        email.failuresLeft.set(1)
        at("2026-12-10T06:00:00Z") shouldBe 0
        statuses(me) shouldBe mapOf("held" to 1)
        lastDay(me) shouldBe null
        at("2026-12-10T06:01:00Z") shouldBe 1
        email.to(addressOf(me)) shouldHaveSize 1
    }

    @Test
    fun `each account gets its own digest with its own counts`() {
        val one = account()
        val two = account()
        send("work.job.assigned", one)
        send("work.job.assigned", two)
        send("work.job.assigned", two)
        at("2026-12-10T06:00:00Z") shouldBe 2
        email.to(addressOf(one)).single().text shouldContain "- Възложена ви е задача: 1"
        email.to(addressOf(two)).single().text shouldContain "- Възложена ви е задача: 2"
    }

    @Test
    fun `one digest covers the notices of every firm the account works in`() {
        val me = account()
        send("work.job.assigned", me)
        send("work.job.assigned", me, from = UUID.randomUUID())
        at("2026-12-10T06:00:00Z") shouldBe 1
        email.to(addressOf(me)).single().text shouldContain "- Възложена ви е задача: 2"
    }

    @Test
    fun `the digest follows the account's language`() {
        val me = account()
        preferences.update(me, PreferenceChange(bg.taxfiller.notification.model.TemplateLocale.EN, false, null, emptyList()))
        send("work.job.assigned", me)
        at("2026-12-10T06:00:00Z") shouldBe 1
        email.to(addressOf(me)).single().let {
            it.subject shouldBe "Your daily notification summary"
            it.text shouldContain "- Job assigned to you: 1"
        }
    }

    @Test
    fun `the hour of the day after midnight in Sofia uses the Sofia date`() {
        val me = account(hour = 0)
        send("work.job.assigned", me)
        at("2026-12-09T21:59:00Z") shouldBe 0 // 23:59 on the 9th in Sofia
        at("2026-12-09T22:00:00Z") shouldBe 1 // 00:00 on the 10th
        lastDay(me) shouldBe LocalDate.of(2026, 12, 10)
    }

    @Test
    fun `the day the clocks go forward gives one digest, at the first moment after the hour that exists`() {
        val me = account(hour = 3) // 03:00 does not exist on 2027-03-28 in Sofia: 02:59 is followed by 04:00
        clock.now = Instant.parse("2027-03-27T20:00:00Z")
        send("work.job.assigned", me)
        at("2027-03-28T00:59:00Z") shouldBe 0 // 02:59
        at("2027-03-28T01:00:00Z") shouldBe 1 // 04:00
        at("2027-03-28T01:30:00Z") shouldBe 0
        at("2027-03-28T20:00:00Z") shouldBe 0
        email.to(addressOf(me)) shouldHaveSize 1
        lastDay(me) shouldBe LocalDate.of(2027, 3, 28)
        // and the next day is an ordinary one
        clock.now = Instant.parse("2027-03-28T10:00:00Z")
        send("work.job.assigned", me)
        at("2027-03-29T00:00:00Z") shouldBe 1 // 03:00 EEST
        email.to(addressOf(me)) shouldHaveSize 2
    }

    @Test
    fun `the day the clocks go back gives one digest although 03 00 happens twice`() {
        val me = account(hour = 3)
        clock.now = Instant.parse("2027-10-30T18:00:00Z")
        send("work.job.assigned", me)
        at("2027-10-30T23:30:00Z") shouldBe 0 // 02:30 EEST
        at("2027-10-31T00:30:00Z") shouldBe 1 // 03:30 EEST, the first time
        at("2027-10-31T01:30:00Z") shouldBe 0 // 03:30 EET, the second time
        at("2027-10-31T02:30:00Z") shouldBe 0
        email.to(addressOf(me)) shouldHaveSize 1
        // mail that arrived in the repeated hour, after the first 03:00, goes with the next day's digest
        clock.now = Instant.parse("2027-10-31T01:10:00Z")
        send("work.job.assigned", me)
        at("2027-10-31T22:00:00Z") shouldBe 0
        at("2027-11-01T01:00:00Z") shouldBe 1 // 03:00 EET
        email.to(addressOf(me)) shouldHaveSize 2
    }

    @Test
    fun `an account without an address ends its held mail as skipped`() {
        val me = account(address = false)
        send("work.job.assigned", me)
        at("2026-12-10T06:00:00Z") shouldBe 0
        statuses(me) shouldBe mapOf("skipped" to 1)
    }

    @Test
    fun `an address on the suppression list gets no digest`() {
        val me = account()
        jdbc
            .sql(
                "insert into email_suppression (address_hash, reason, user_id, created_at, updated_at) values (?, 'complaint', ?, now(), now())",
            ).params(HmacAddressHasher(HASH_KEY).hash(addressOf(me)), me)
            .update()
        send("work.job.assigned", me)
        at("2026-12-10T06:00:00Z") shouldBe 0
        email.to(addressOf(me)).shouldBeEmpty()
        jdbc
            .sql("select failure from notification_delivery where account_id = ? and channel = 'email'")
            .param(me)
            .query(String::class.java)
            .single() shouldBe "complaint"
    }

    @Test
    fun `an account that unsubscribed from the digest gets none`() {
        val me = account()
        jdbc
            .sql(
                "insert into email_preference (account_id, category, enabled, updated_at) values (?, 'digest', false, now())",
            ).param(me)
            .update()
        send("work.job.assigned", me)
        at("2026-12-10T06:00:00Z") shouldBe 0
        email.to(addressOf(me)).shouldBeEmpty()
        statuses(me) shouldBe mapOf("skipped" to 1)
    }

    @Test
    fun `a row whose client was muted, or whose account chose urgent only, after it was held is not counted`() {
        val me = account()
        val muted = UUID.randomUUID()
        send("work.job.assigned", me, mapOf("jobId" to UUID.randomUUID().toString(), "clientId" to muted.toString()))
        send("work.job.assigned", me, mapOf("jobId" to UUID.randomUUID().toString(), "clientId" to UUID.randomUUID().toString()))
        send("work.approval.answered", me, mapOf("approvalId" to UUID.randomUUID().toString()))
        statuses(me) shouldBe mapOf("held" to 3)
        controls.mute(me, firm, Mute(MuteKind.CLIENT, muted, null))
        at("2026-12-10T06:00:00Z") shouldBe 1
        val mail = email.to(addressOf(me)).single()
        mail.text shouldContain "- Възложена ви е задача: 1"
        statuses(me) shouldBe mapOf("sent" to 2, "skipped" to 1)
        failures(me) shouldBe listOf("muted")

        // urgent only switched on after the mail was held: nothing is left to report, no mail, no count
        val other = account()
        send("work.job.assigned", other)
        controls.setUrgentOnly(other, firm, true)
        at("2026-12-11T06:00:00Z") shouldBe 0
        email.to(addressOf(other)).shouldBeEmpty()
        statuses(other) shouldBe mapOf("skipped" to 1)
        failures(other) shouldBe listOf("urgent_only")
    }

    private fun failures(account: UUID): List<String> =
        jdbc
            .sql("select failure from notification_delivery where account_id = ? and channel = 'email' and failure is not null")
            .param(account)
            .query(String::class.java)
            .list()

    @Test
    fun `switching the digest off sends what it held on its own`() {
        val me = account()
        send("work.job.assigned", me)
        statuses(me) shouldBe mapOf("held" to 1)
        preferences.update(me, PreferenceChange(null, false, null, emptyList(), digest = DigestChange(false, null)))
        statuses(me) shouldBe mapOf("scheduled" to 1)
        deliveries.runDue()
        email.to(addressOf(me)) shouldHaveSize 1
        preferences.view(me).preferences.digest shouldBe null
    }

    @Test
    fun `with the flag off nothing is held any more and what was held is released`() {
        val me = account()
        send("work.job.assigned", me)
        flags.on = false
        at("2026-12-10T06:00:00Z") shouldBe 0
        statuses(me) shouldBe mapOf("scheduled" to 1)
        flags.on = true
        deliveries.runDue()
        email.to(addressOf(me)) shouldHaveSize 1
    }
}
