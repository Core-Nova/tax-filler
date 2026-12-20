package bg.taxfiller.identity

import bg.taxfiller.identity.config.InactiveAccountPurgeJob
import bg.taxfiller.identity.event.NotifyInactivityNotifier
import bg.taxfiller.identity.model.FeatureFlags
import bg.taxfiller.identity.model.InactivityPurgeSettings
import bg.taxfiller.identity.model.PurgeHold
import bg.taxfiller.identity.model.PurgeOutcome
import bg.taxfiller.identity.repository.AccountErasureRepository
import bg.taxfiller.identity.repository.AdminUserRepository
import bg.taxfiller.identity.repository.InactiveAccountRepository
import bg.taxfiller.identity.service.AccountErasureService
import bg.taxfiller.identity.service.InactiveAccountPurgeService
import bg.taxfiller.identity.service.InactivityMetrics
import bg.taxfiller.identity.service.InactivityNotifier
import bg.taxfiller.identity.service.InactivityPurgePorts
import bg.taxfiller.security.Role
import bg.taxfiller.security.authz.DecisionRecord
import bg.taxfiller.security.authz.DecisionRecorder
import io.kotest.matchers.collections.shouldBeEmpty
import io.kotest.matchers.collections.shouldContain
import io.kotest.matchers.collections.shouldHaveSize
import io.kotest.matchers.collections.shouldNotContain
import io.kotest.matchers.shouldBe
import io.kotest.matchers.string.shouldContain
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.beans.factory.annotation.Qualifier
import org.springframework.dao.DataAccessResourceFailureException
import org.springframework.transaction.PlatformTransactionManager
import java.sql.Timestamp
import java.time.Duration
import java.time.Instant
import java.time.LocalDate
import java.util.UUID
import java.util.concurrent.CopyOnWriteArrayList

/**
 * V17: accounts unused for the period are warned once, then deleted through the account deletion path; a sign-in cancels
 * the warning; staff, firm members, owners of unclaimed clients, unverified and locked accounts are kept; the flag decides
 * whether the job does anything. Every run uses its own clock in the year 2000 and the test's accounts are dated back to
 * 1998, so the accounts other tests keep in the shared schema (used "in the future" for this clock) are never touched.
 */
class InactiveAccountPurgeTest : IdentityTestBase() {
    @Autowired lateinit var inactive: InactiveAccountRepository

    @Autowired lateinit var erasureRows: AccountErasureRepository

    @Autowired lateinit var erasure: AccountErasureService

    @Autowired lateinit var adminUsers: AdminUserRepository

    @Autowired lateinit var transactions: PlatformTransactionManager

    @Autowired
    @Qualifier("inactivityNotifier")
    lateinit var outboxNotifier: InactivityNotifier

    private val start: Instant = Instant.parse("2000-06-01T09:00:00Z")

    /** Last activity of the test's accounts: 700 days before [start], so the warning (730 - 30 days) is due from [start] on. */
    private val lastActive: Instant = start.minus(Duration.ofDays(700))

    private val settings = InactivityPurgeSettings(periodDays = 730, warningDays = 30, batchSize = 100)

    private class Warnings : InactivityNotifier {
        val sent = CopyOnWriteArrayList<Pair<UUID, LocalDate>>()

        override fun warn(
            userId: UUID,
            email: String,
            deleteOn: LocalDate,
        ) {
            sent.add(userId to deleteOn)
        }
    }

    private class Metrics : InactivityMetrics {
        val counts = mutableMapOf<PurgeOutcome, Int>()
        var held: Map<PurgeHold, Long> = emptyMap()

        override fun counted(
            outcome: PurgeOutcome,
            count: Int,
        ) {
            counts.merge(outcome, count, Int::plus)
        }

        override fun held(counts: Map<PurgeHold, Long>) {
            held = counts
        }
    }

    private val audit = CopyOnWriteArrayList<DecisionRecord>()

    private fun service(
        at: Instant,
        notifier: InactivityNotifier,
        metrics: InactivityMetrics = InactivityMetrics.NONE,
    ) = InactiveAccountPurgeService(
        InactivityPurgePorts(inactive, erasureRows, erasure, notifier, DecisionRecorder { audit.add(it) }, metrics),
        transactions,
        MutableClock(at),
        settings,
    )

    /** A verified account last used at [lastActive], with [roles] on top of TAX_USER. */
    private fun unusedAccount(vararg roles: Role): UUID {
        val (id, _) = createUser(*roles)
        jdbc
            .sql("update app_user set inactivity_since = ?, last_sign_in_at = null where id = ?")
            .params(Timestamp.from(lastActive), id)
            .update()
        return id
    }

    private fun status(id: UUID): String =
        jdbc
            .sql("select status from app_user where id = ?")
            .param(id)
            .query(String::class.java)
            .single()

    private fun warningRows(id: UUID): Int =
        jdbc
            .sql("select count(*) from inactivity_warning where user_id = ?")
            .param(id)
            .query(Int::class.java)
            .single()

    /** Makes [user] an active member of a new firm from [at] on. */
    private fun joinFirm(
        user: UUID,
        at: Instant,
    ) {
        val firm = UUID.randomUUID()
        val time = Timestamp.from(at)
        jdbc
            .sql("insert into firm (id, name, created_by, created_at, updated_at) values (?, 'Test firm', ?, ?, ?)")
            .params(firm, user, time, time)
            .update()
        jdbc
            .sql(
                "insert into membership (id, firm_id, user_id, roles, status, joined_at) " +
                    "values (?, ?, ?, array['accountant'], 'active', ?)",
            ).params(UUID.randomUUID(), firm, user, time)
            .update()
    }

    private fun days(n: Long): Instant = start.plus(Duration.ofDays(n))

    @Test
    fun `an unused account is warned once, kept until the day named, then deleted through the deletion path and audited`() {
        val user = unusedAccount()
        val warnings = Warnings()
        service(start.minus(Duration.ofDays(1)), warnings).run()
        warnings.sent.map { it.first } shouldNotContain user

        service(start, warnings).run()
        warnings.sent.filter { it.first == user } shouldBe listOf(user to LocalDate.of(2000, 7, 1))
        service(days(1), warnings).run()
        service(days(29), warnings).run()
        warnings.sent.filter { it.first == user } shouldHaveSize 1
        status(user) shouldBe "active"

        val metrics = Metrics()
        service(days(30), warnings, metrics).run()
        status(user) shouldBe "deleted"
        warningRows(user) shouldBe 0
        jdbc
            .sql("select count(*) from outbox_event where subject = 'user.deleted' and payload->>'userId' = ?")
            .param(user.toString())
            .query(Int::class.java)
            .single() shouldBe 1
        val record = audit.single { it.owner == user.toString() }
        record.subject shouldBe "identity-service"
        record.actor shouldBe null
        record.relationship shouldBe "service"
        record.bundle shouldBe "inactivity_purge"
        record.permission shouldBe "account.delete"
        record.resourceId shouldBe user.toString()
        (metrics.counts[PurgeOutcome.DELETED] ?: 0) shouldBe 1

        // idempotent: nothing more happens to a deleted account
        service(days(31), warnings).run()
        audit.filter { it.owner == user.toString() } shouldHaveSize 1
    }

    @Test
    fun `a sign-in after the warning cancels it, and a new period of disuse warns again`() {
        val user = unusedAccount()
        val warnings = Warnings()
        service(start, warnings).run()
        warningRows(user) shouldBe 1

        adminUsers.recordSignIn(user, days(5))
        service(days(31), warnings).run()
        status(user) shouldBe "active"
        warningRows(user) shouldBe 0

        service(days(5 + 699), warnings).run()
        warnings.sent.filter { it.first == user } shouldHaveSize 1
        service(days(5 + 700), warnings).run()
        warnings.sent.filter { it.first == user } shouldHaveSize 2
    }

    @Test
    fun `a late warning still leaves the full warning time before deletion`() {
        val user = unusedAccount()
        val warnings = Warnings()
        // the job was off: the account has been unused for 790 days when it is first warned
        service(days(90), warnings).run()
        warnings.sent.filter { it.first == user } shouldBe listOf(user to LocalDate.of(2000, 9, 29))
        service(days(119), warnings).run()
        status(user) shouldBe "active"
        service(days(120), warnings).run()
        status(user) shouldBe "deleted"
    }

    @Test
    fun `staff, firm members, unverified and locked accounts are never warned or deleted, and are counted as held`() {
        val staff = unusedAccount(Role.SUPPORT)
        val member = unusedAccount()
        joinFirm(member, lastActive)
        val unverified = unusedAccount()
        jdbc.sql("update app_user set email_verified = false where id = ?").param(unverified).update()
        val locked = unusedAccount()
        jdbc.sql("update app_user set status = 'locked' where id = ?").param(locked).update()
        val kept = listOf(staff, member, unverified, locked)

        val warnings = Warnings()
        val metrics = Metrics()
        service(start, warnings).run()
        service(days(400), warnings, metrics).run()
        warnings.sent
            .map { it.first }
            .filter { it in kept }
            .shouldBeEmpty()
        kept.forEach { status(it) shouldBe (if (it == locked) "locked" else "active") }
        (metrics.held.getValue(PurgeHold.STAFF) >= 1) shouldBe true
        (metrics.held.getValue(PurgeHold.FIRM_MEMBER) >= 1) shouldBe true
        (metrics.held.getValue(PurgeHold.UNVERIFIED) >= 1) shouldBe true
        (metrics.held.getValue(PurgeHold.LOCKED) >= 1) shouldBe true
    }

    @Test
    fun `an account that joins a firm after its warning is not deleted`() {
        val user = unusedAccount()
        service(start, Warnings()).run()
        joinFirm(user, start)
        service(days(40), Warnings()).run()
        status(user) shouldBe "active"
        warningRows(user) shouldBe 0
    }

    @Test
    fun `the warning is an outbox e-mail with the day and the account link, in the claiming transaction`() {
        val user = unusedAccount()
        service(start, outboxNotifier).run()
        val payload =
            jdbc
                .sql(
                    "select payload::text from outbox_event " +
                        "where subject = 'notify.email.requested' and payload->'recipient'->>'userId' = ?",
                ).param(user.toString())
                .query(String::class.java)
                .single()
        payload shouldContain NotifyInactivityNotifier.TEMPLATE
        // jsonb text puts a space after each colon
        payload shouldContain "\"date\": \"2000-07-01\""
        payload shouldContain "${props.publicBaseUrl}/account"
        payload shouldContain NotifyInactivityNotifier.REASON
    }

    @Test
    fun `a failed e-mail request rolls the claim back, so the next run warns`() {
        val user = unusedAccount()
        val failing =
            InactivityNotifier { id, _, _ ->
                if (id == user) throw DataAccessResourceFailureException("outbox")
            }
        service(start, failing).run()
        warningRows(user) shouldBe 0
        val warnings = Warnings()
        service(days(1), warnings).run()
        warnings.sent.map { it.first } shouldContain user
    }

    @Test
    fun `the job does nothing while the flag is off`() {
        val user = unusedAccount()
        val warnings = Warnings()
        val off =
            object : FeatureFlags {
                override fun enabled(key: String) = false
            }
        val on =
            object : FeatureFlags {
                override fun enabled(key: String) = key == FeatureFlags.INACTIVITY_PURGE
            }
        InactiveAccountPurgeJob(service(start, warnings), off).tick()
        warnings.sent.map { it.first } shouldNotContain user
        InactiveAccountPurgeJob(service(start, warnings), on).tick()
        warnings.sent.map { it.first } shouldContain user
    }
}
