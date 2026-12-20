package bg.taxfiller.notification

import bg.taxfiller.notification.client.ContactPoints
import bg.taxfiller.notification.client.ProviderFailureException
import bg.taxfiller.notification.client.PushMessage
import bg.taxfiller.notification.client.PushReceipt
import bg.taxfiller.notification.client.PushReceipts
import bg.taxfiller.notification.client.PushResult
import bg.taxfiller.notification.client.PushSender
import bg.taxfiller.notification.client.RecipientDirectory
import bg.taxfiller.notification.client.SmsSender
import bg.taxfiller.notification.client.TextMessage
import bg.taxfiller.notification.client.ViberSender
import bg.taxfiller.notification.model.Channel
import bg.taxfiller.notification.model.DeliveryStatus
import bg.taxfiller.notification.model.FeatureFlags
import bg.taxfiller.notification.model.NoticeMetrics
import bg.taxfiller.notification.model.NoticeRefusal
import ch.qos.logback.classic.Logger
import ch.qos.logback.classic.spi.ILoggingEvent
import ch.qos.logback.core.read.ListAppender
import org.slf4j.LoggerFactory
import org.springframework.boot.test.context.TestConfiguration
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Primary
import java.time.Clock
import java.time.Instant
import java.time.ZoneId
import java.time.ZoneOffset
import java.util.UUID
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.CopyOnWriteArrayList
import java.util.concurrent.atomic.AtomicInteger

/** A clock the test moves by hand. */
class MutableClock(
    @Volatile var now: Instant = Instant.parse("2026-12-09T10:00:00Z"),
) : Clock() {
    override fun getZone(): ZoneId = ZoneOffset.UTC

    override fun withZone(zone: ZoneId?): Clock = this

    override fun instant(): Instant = now
}

/** Made-up contact points per account (`.test` addresses, a fictional number). */
class FakeDirectory : RecipientDirectory {
    val points = ConcurrentHashMap<UUID, ContactPoints>()

    /** Set by the tests that need the real lookup (over a fake identity-service) behind the whole delivery path. */
    @Volatile var real: RecipientDirectory? = null

    override fun lookup(accountId: UUID): ContactPoints = real?.lookup(accountId) ?: points[accountId] ?: ContactPoints(null, null)
}

/** Records pushes; can fail the next sends or report tokens as gone. */
class FakePushSender : PushSender {
    val sent = CopyOnWriteArrayList<PushMessage>()
    val failuresLeft = AtomicInteger(0)
    val gone: MutableSet<String> = ConcurrentHashMap.newKeySet()

    override fun send(message: PushMessage): PushResult {
        if (failuresLeft.getAndUpdate { if (it > 0) it - 1 else 0 } > 0) error("push provider down")
        val delivered = message.tokens.filterNot { it in gone }
        if (delivered.isNotEmpty()) sent.add(message.copy(tokens = delivered))
        val tickets = delivered.associateWith { "ticket-${ticketCount.incrementAndGet()}" }
        return PushResult(
            delivered.isNotEmpty(),
            tickets.values.firstOrNull(),
            message.tokens.filter { it in gone }.toSet(),
            tickets,
        )
    }

    private val ticketCount = AtomicInteger(0)
}

/** Receipts the test sets by ticket id; a ticket not set has no receipt yet. */
class FakePushReceipts : PushReceipts {
    val answers = ConcurrentHashMap<String, PushReceipt>()
    val asked = CopyOnWriteArrayList<List<String>>()

    override fun fetch(ticketIds: List<String>): Map<String, PushReceipt> {
        asked.add(ticketIds)
        return ticketIds.filter { answers.containsKey(it) }.associateWith { answers.getValue(it) }
    }
}

/** Records SMS messages; can fail the next sends with [failure] (retryable or not). */
class FakeSmsSender : SmsSender {
    val sent = CopyOnWriteArrayList<TextMessage>()
    val failuresLeft = AtomicInteger(0)

    @Volatile var failure = ProviderFailureException("http_503", true)

    override fun send(message: TextMessage): String {
        if (failuresLeft.getAndUpdate { if (it > 0) it - 1 else 0 } > 0) throw failure
        sent.add(message)
        return "sms-${sent.size}"
    }
}

/** Records Viber messages; can fail the next sends with [failure] (retryable or not). */
class FakeViberSender : ViberSender {
    val sent = CopyOnWriteArrayList<TextMessage>()
    val failuresLeft = AtomicInteger(0)

    @Volatile var failure = ProviderFailureException("http_503", true)

    override fun send(message: TextMessage): String {
        if (failuresLeft.getAndUpdate { if (it > 0) it - 1 else 0 } > 0) throw failure
        sent.add(message)
        return "viber-${sent.size}"
    }
}

class FakeFlags : FeatureFlags {
    @Volatile var on = true

    /** Keys switched off on their own while [on] is true. */
    val off: MutableSet<String> = ConcurrentHashMap.newKeySet()

    override fun enabled(
        key: String,
        firmId: String?,
    ): Boolean = on && key !in off
}

/** Counts per code, as the Micrometer counters would. */
class FakeMetrics : NoticeMetrics {
    val refusals = ConcurrentHashMap<NoticeRefusal, AtomicInteger>()
    val deliveries = ConcurrentHashMap<Pair<Channel, DeliveryStatus>, AtomicInteger>()
    val wouldRefusals = ConcurrentHashMap<NoticeRefusal, AtomicInteger>()

    override fun refused(reason: NoticeRefusal) {
        refusals.computeIfAbsent(reason) { AtomicInteger() }.incrementAndGet()
    }

    override fun wouldRefuse(reason: NoticeRefusal) {
        wouldRefusals.computeIfAbsent(reason) { AtomicInteger() }.incrementAndGet()
    }

    fun wouldRefuseCount(reason: NoticeRefusal): Int = wouldRefusals[reason]?.get() ?: 0

    override fun delivered(
        channel: Channel,
        status: DeliveryStatus,
    ) {
        deliveries.computeIfAbsent(channel to status) { AtomicInteger() }.incrementAndGet()
    }

    fun refusedCount(reason: NoticeRefusal): Int = refusals[reason]?.get() ?: 0
}

/** Every log line of the application while a test runs, as formatted (before the redacting converter). */
class LogCapture : AutoCloseable {
    private val root = LoggerFactory.getLogger(org.slf4j.Logger.ROOT_LOGGER_NAME) as Logger
    private val appender = ListAppender<ILoggingEvent>().also { it.start() }

    init {
        root.addAppender(appender)
    }

    fun text(): String = appender.list.joinToString("\n") { it.formattedMessage + " " + (it.throwableProxy?.message ?: "") }

    override fun close() {
        root.detachAppender(appender)
    }
}

@TestConfiguration
class NoticeTestBeans {
    @Bean
    @Primary
    fun mutableClock(): MutableClock = MutableClock()

    @Bean
    @Primary
    fun fakeDirectory(): FakeDirectory = FakeDirectory()

    @Bean
    @Primary
    fun fakePushSender(): FakePushSender = FakePushSender()

    @Bean
    @Primary
    fun fakePushReceipts(): FakePushReceipts = FakePushReceipts()

    @Bean
    @Primary
    fun fakeSmsSender(): FakeSmsSender = FakeSmsSender()

    @Bean
    @Primary
    fun fakeViberSender(): FakeViberSender = FakeViberSender()

    @Bean
    @Primary
    fun fakeFlags(): FakeFlags = FakeFlags()

    @Bean
    @Primary
    fun fakeMetrics(): FakeMetrics = FakeMetrics()
}
