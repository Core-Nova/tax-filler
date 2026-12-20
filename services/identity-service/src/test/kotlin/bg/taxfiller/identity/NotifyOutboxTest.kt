package bg.taxfiller.identity

import bg.taxfiller.identity.config.SpringTransactionRunner
import bg.taxfiller.identity.event.NotifyApprovalLinkNotifier
import bg.taxfiller.identity.event.NotifyBreakGlassNotifier
import bg.taxfiller.identity.event.NotifyClientClaimNotifier
import bg.taxfiller.identity.event.NotifyDelegationInvitationNotifier
import bg.taxfiller.identity.event.NotifyEmailChangeNotifier
import bg.taxfiller.identity.event.NotifyFirmInvitationNotifier
import bg.taxfiller.identity.event.NotifyPortalInvitationNotifier
import bg.taxfiller.identity.event.NotifySecurityNotifier
import bg.taxfiller.identity.event.OutboxEmailChannel
import bg.taxfiller.identity.repository.NotifyOutboxRepository
import bg.taxfiller.identity.service.NotifyOutboxCleanupService
import bg.taxfiller.messaging.CommandPublisher
import bg.taxfiller.messaging.EmailRequested
import bg.taxfiller.messaging.NotifyContract
import bg.taxfiller.messaging.OutboxRelay
import bg.taxfiller.messaging.OutboxStore
import com.fasterxml.jackson.module.kotlin.readValue
import io.kotest.matchers.collections.shouldBeEmpty
import io.kotest.matchers.collections.shouldHaveSize
import io.kotest.matchers.shouldBe
import io.kotest.matchers.shouldNotBe
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.beans.factory.annotation.Qualifier
import org.springframework.transaction.PlatformTransactionManager
import org.springframework.transaction.support.TransactionTemplate
import java.time.Clock
import java.time.Duration
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneOffset
import java.util.UUID
import java.util.concurrent.CopyOnWriteArrayList

/**
 * OP21: every identity e-mail notifier writes its `notify.email.requested` command to the identity outbox in the caller's
 * transaction, and the payload (address and link) of a published `notify.*` row is blanked by the cleanup while the row
 * itself, unpublished rows and other subjects keep the normal outbox retention. Fixed clocks in the past, so the relay and
 * the cleanup only reach the rows of this class.
 */
class NotifyOutboxTest : IdentityTestBase() {
    @Autowired
    @Qualifier("identityOutboxStore")
    lateinit var outbox: OutboxStore

    @Autowired lateinit var txManager: PlatformTransactionManager

    @Autowired lateinit var notifyRows: NotifyOutboxRepository

    private class Recording : CommandPublisher {
        val published = CopyOnWriteArrayList<Pair<String, String>>()

        override fun publish(
            subject: String,
            messageId: String,
            data: ByteArray,
        ) {
            published.add(subject to messageId)
        }
    }

    private data class Row(
        val id: UUID,
        val payload: String,
        val published: Boolean,
    )

    private val created = Instant.parse("2026-11-01T10:00:00Z")
    private val createdClock = Clock.fixed(created, ZoneOffset.UTC)
    private val lastDay = LocalDate.parse("2026-11-15")
    private val tx by lazy { TransactionTemplate(txManager) }

    /** One call per notifier method moved in OP21, each filed under the account id it is given. */
    private fun calls(): Map<String, (UUID) -> Unit> {
        val channel = OutboxEmailChannel(outbox, json, createdClock)
        val approval = NotifyApprovalLinkNotifier(channel, props)
        val security = NotifySecurityNotifier(channel, props)
        val link = "http://localhost:8082/x?token=t"
        val mail = "op21@example.test"
        return mapOf(
            "delegation_invitation" to { id ->
                NotifyDelegationInvitationNotifier(channel, props).requestInvitation(id, mail, link, lastDay)
            },
            "firm_invitation" to { id -> NotifyFirmInvitationNotifier(channel, props).requestInvitation(id, mail, link, lastDay) },
            "portal_invitation" to { id -> NotifyPortalInvitationNotifier(channel, props).requestInvitation(id, mail, link, lastDay) },
            "client_claim_invitation" to { id -> NotifyClientClaimNotifier(channel, props).requestClaim(id, mail, link, lastDay) },
            "client_approval_request" to { id -> approval.requestLink(id, mail, link, lastDay) },
            "approval_code" to { id -> approval.requestCode(id, mail, "123456") },
            "break_glass_opened" to { id -> NotifyBreakGlassNotifier(channel, props).opened(id, mail, created) },
            "password_changed" to { id -> security.passwordChanged(id, mail, created) },
            "new_sign_in" to { id -> security.newSignIn(id, mail, created) },
            "two_factor_changed" to { id -> security.twoFactorChanged(id, mail, created) },
            "sign_in_method_changed" to { id -> security.signInMethodChanged(id, mail, created, linked = true) },
            "email_changed_notice" to { id -> security.emailChanged(id, mail, created) },
            "email_change_confirm" to { id -> NotifyEmailChangeNotifier(channel, props).requestConfirmation(id, mail, link, lastDay) },
        )
    }

    private fun rowsFor(userId: UUID): List<Row> =
        jdbc
            .sql(
                "select id, payload::text, published_at is not null from outbox_event " +
                    "where subject = ? and payload->'recipient'->>'userId' = ?",
            ).params(NotifyContract.EMAIL_REQUESTED, userId.toString())
            .query { rs, _ -> Row(rs.getObject(1, UUID::class.java), rs.getString(2), rs.getBoolean(3)) }
            .list()

    private fun rowById(id: UUID): Row? =
        jdbc
            .sql("select id, payload::text, published_at is not null from outbox_event where id = ?")
            .param(id)
            .query { rs, _ -> Row(rs.getObject(1, UUID::class.java), rs.getString(2), rs.getBoolean(3)) }
            .optional()
            .orElse(null)

    private fun relay(
        publisher: CommandPublisher,
        at: Instant,
    ) = OutboxRelay(outbox, publisher, SpringTransactionRunner(TransactionTemplate(txManager)), Clock.fixed(at, ZoneOffset.UTC))

    private fun cleanup(
        at: Instant,
        keep: Duration = Duration.ZERO,
    ) = NotifyOutboxCleanupService(notifyRows, Clock.fixed(at, ZoneOffset.UTC), keep)

    @Test
    fun `each moved notifier writes its command in the caller's transaction and nothing when it rolls back`() {
        for ((template, call) in calls()) {
            val kept = UUID.randomUUID()
            val dropped = UUID.randomUUID()
            tx.executeWithoutResult { call(kept) }
            tx.executeWithoutResult {
                call(dropped)
                rowsFor(dropped) shouldHaveSize 1 // visible inside the transaction
                it.setRollbackOnly()
            }

            val row = rowsFor(kept).single()
            val command = json.readValue<EmailRequested>(row.payload)
            command.template shouldBe template
            command.messageId shouldBe row.id.toString()
            row.published shouldBe false
            rowsFor(dropped).shouldBeEmpty()
        }
    }

    @Test
    fun `the relay publishes each moved notifier's command once, under its row id`() {
        val users = calls().map { (_, call) -> UUID.randomUUID().also { id -> tx.executeWithoutResult { call(id) } } }
        val ids = users.map { rowsFor(it).single().id.toString() }

        val rec = Recording()
        val relay = relay(rec, created.plus(Duration.ofHours(1)))
        repeat(RELAY_ROUNDS) { relay.runOnce() }
        relay.runOnce()

        ids.forEach { id ->
            val mine = rec.published.filter { it.second == id }
            mine shouldHaveSize 1
            mine.single().first shouldBe NotifyContract.EMAIL_REQUESTED
        }
        users.forEach { rowsFor(it).single().published shouldBe true }
    }

    @Test
    fun `a published notify row loses its payload within the cleanup, an unpublished one and other subjects never`() {
        val published = UUID.randomUUID()
        val waiting = UUID.randomUUID()
        val event = UUID.randomUUID()
        val payload = """{"recipient":{"userId":"${UUID.randomUUID()}","email":"op21@example.test"},"params":{"link":"x"}}"""
        tx.executeWithoutResult {
            outbox.add(published, NotifyContract.EMAIL_REQUESTED, payload, created)
            outbox.add(waiting, NotifyContract.EMAIL_REQUESTED, payload, created)
            outbox.add(event, OTHER_SUBJECT, payload, created)
        }
        val publishedAt = created.plus(Duration.ofMinutes(1))
        tx.executeWithoutResult {
            outbox.markPublished(published, publishedAt)
            outbox.markPublished(event, publishedAt)
        }

        cleanup(publishedAt.plus(Duration.ofMinutes(2)), keep = Duration.ofMinutes(5)).run()
        rowById(published)!!.payload shouldNotBe "{}" // still within the configured keep
        cleanup(publishedAt.plus(Duration.ofMinutes(5))).run() shouldBe 1

        rowById(published)!!.payload shouldBe "{}"
        rowById(published)!!.published shouldBe true // id and timestamps stay for de-duplication and metrics
        json.readTree(rowById(waiting)!!.payload) shouldBe json.readTree(payload)
        json.readTree(rowById(event)!!.payload) shouldBe json.readTree(payload)
        cleanup(publishedAt.plus(Duration.ofMinutes(10))).run() shouldBe 0 // nothing left to blank
    }

    @Test
    fun `published rows of every subject keep the normal retention, the blanked notify row included`() {
        val published = UUID.randomUUID()
        val event = UUID.randomUUID()
        tx.executeWithoutResult {
            outbox.add(published, NotifyContract.EMAIL_REQUESTED, """{"params":{"link":"x"}}""", created)
            outbox.add(event, OTHER_SUBJECT, """{"eventId":"e"}""", created)
            outbox.markPublished(published, created)
            outbox.markPublished(event, created)
        }
        cleanup(created).run()

        relay(Recording(), created.plus(Duration.ofDays(6))).runOnce()
        rowById(published)!!.payload shouldBe "{}"
        json.readTree(rowById(event)!!.payload) shouldBe json.readTree("""{"eventId":"e"}""")

        relay(Recording(), created.plus(Duration.ofDays(8))).runOnce()
        rowById(published) shouldBe null
        rowById(event) shouldBe null
    }

    private companion object {
        const val RELAY_ROUNDS = 40
        const val OTHER_SUBJECT = "identity.op21.test"
    }
}
