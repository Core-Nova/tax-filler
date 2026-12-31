package bg.taxfiller.identity

import bg.taxfiller.identity.config.UnconfirmedAccountPurgeJob
import bg.taxfiller.identity.mapper.PurgeAuditMapper
import bg.taxfiller.identity.model.EmailHashes
import bg.taxfiller.identity.model.FeatureFlags
import bg.taxfiller.identity.model.PurgeOutcome
import bg.taxfiller.identity.model.UnconfirmedPurgeSettings
import bg.taxfiller.identity.repository.AccountErasureRepository
import bg.taxfiller.identity.repository.UnconfirmedAccountRepository
import bg.taxfiller.identity.repository.UserRepository
import bg.taxfiller.identity.service.AccountErasureService
import bg.taxfiller.identity.service.PurgeSteps
import bg.taxfiller.identity.service.UnconfirmedAccountPurgeService
import bg.taxfiller.identity.service.UserService
import bg.taxfiller.security.Role
import bg.taxfiller.security.authz.DecisionRecord
import bg.taxfiller.security.authz.DecisionRecorder
import io.kotest.matchers.collections.shouldBeEmpty
import io.kotest.matchers.shouldBe
import io.kotest.matchers.shouldNotBe
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.assertThrows
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.http.MediaType
import org.springframework.test.web.servlet.post
import org.springframework.transaction.PlatformTransactionManager
import org.springframework.transaction.support.TransactionTemplate
import java.sql.Timestamp
import java.time.Duration
import java.time.Instant
import java.util.UUID
import java.util.concurrent.CompletableFuture
import java.util.concurrent.CopyOnWriteArrayList
import java.util.concurrent.TimeUnit

/**
 * V49 (review L2-14): accounts whose address was never confirmed go after the period, through the account deletion path; every
 * safeguard keeps the account; a confirmation, a resend and a new sign-up cannot collide with the deletion. Runs use their own
 * clock in the year 2000 and the test's accounts are dated back before it, so other tests' accounts are never touched.
 */
class UnconfirmedAccountPurgeTest : IdentityTestBase() {
    @Autowired lateinit var accounts: UnconfirmedAccountRepository

    @Autowired lateinit var erasureRows: AccountErasureRepository

    @Autowired lateinit var erasure: AccountErasureService

    @Autowired lateinit var transactions: PlatformTransactionManager

    @Autowired lateinit var users: UserRepository

    @Autowired lateinit var userService: UserService

    private val made: Instant = Instant.parse("2000-06-01T09:00:00Z")
    private val due: Instant = made.plus(Duration.ofDays(30))
    private val audit = CopyOnWriteArrayList<DecisionRecord>()

    private fun service(
        at: Instant,
        recorder: DecisionRecorder = DecisionRecorder { audit.add(it) },
    ) = UnconfirmedAccountPurgeService(
        accounts,
        PurgeSteps(erasureRows, erasure, recorder, transactions, PurgeAuditMapper.UNCONFIRMED),
        { outcome, count -> counts.merge(outcome, count, Int::plus) },
        MutableClock(at),
        UnconfirmedPurgeSettings(periodDays = 30, batchSize = 100),
    )

    private val counts = mutableMapOf<PurgeOutcome, Int>()

    private fun signUp(email: String) =
        mvc.post("/v1/users") {
            contentType = MediaType.APPLICATION_JSON
            content = json.writeValueAsString(mapOf("email" to email, "password" to PASSWORD, "acceptTerms" to true))
        }

    private fun confirm(token: String) =
        mvc.post("/v1/users/verify") {
            contentType = MediaType.APPLICATION_JSON
            content = json.writeValueAsString(mapOf("token" to token))
        }

    /** An account made at [made] whose confirmation link ran out a day later, never used. */
    private fun unconfirmed(email: String = newEmail()): UUID {
        signUp(email)
        val id = userId(email)
        jdbc.sql("update app_user set created_at = ? where id = ?").params(Timestamp.from(made), id).update()
        linkEnds(id, made.plus(Duration.ofDays(1)))
        return id
    }

    private fun linkEnds(
        id: UUID,
        at: Instant,
    ) {
        jdbc.sql("update one_time_token set expires_at = ? where user_id = ?").params(Timestamp.from(at), id).update()
    }

    private fun status(id: UUID): String =
        jdbc
            .sql("select status from app_user where id = ?")
            .param(id)
            .query(String::class.java)
            .single()

    private fun deletedEvents(id: UUID): Int =
        jdbc
            .sql("select count(*) from outbox_event where subject = 'user.deleted' and payload->>'userId' = ?")
            .param(id.toString())
            .query(Int::class.java)
            .single()

    private fun mailsTo(id: UUID): Int = notifier.sent.count { it.userId == id }

    private fun update(
        sql: String,
        vararg params: Any,
    ) {
        jdbc.sql(sql).params(*params).update() shouldBe 1
    }

    @Test
    fun `an account not confirmed for 30 days is deleted once, with the event and an audit record and without a mail`() {
        val email = newEmail()
        val id = unconfirmed(email)
        val mails = mailsTo(id)
        service(due.minusSeconds(1)).run()
        status(id) shouldBe "active"

        service(due).run().deleted shouldBe 1
        status(id) shouldBe "deleted"
        deletedEvents(id) shouldBe 1
        mailsTo(id) shouldBe mails
        jdbc
            .sql("select count(*) from outbox_event where subject = 'notify.email.requested' and payload->'recipient'->>'userId' = ?")
            .param(id.toString())
            .query(Int::class.java)
            .single() shouldBe 0
        val record = audit.single { it.owner == id.toString() }
        record.bundle shouldBe "unconfirmed_account_purge"
        record.subject shouldBe "identity-service"
        record.actor shouldBe null
        record.permission shouldBe "account.delete"
        counts[PurgeOutcome.DELETED] shouldBe 1

        service(due.plus(Duration.ofDays(1))).run().deleted shouldBe 0
        deletedEvents(id) shouldBe 1
        // the address is free again
        signUp(email).andExpect { status { isAccepted() } }
        userId(email) shouldNotBe id
    }

    @Test
    fun `a confirmed, signed-in, locked or staff account is never deleted`() {
        val confirmed = unconfirmed()
        update("update app_user set email_verified = true where id = ?", confirmed)
        val signedIn = unconfirmed()
        update("update app_user set last_sign_in_at = ? where id = ?", Timestamp.from(made), signedIn)
        val withSession = unconfirmed()
        sessionOf(withSession)
        val oncePressed = unconfirmed()
        update("update one_time_token set used_at = ? where user_id = ?", Timestamp.from(made), oncePressed)
        val locked = unconfirmed()
        update("update app_user set status = 'locked' where id = ?", locked)
        val staff =
            listOf(Role.SUPPORT, Role.ADMIN, Role.ANALYST).map { role ->
                unconfirmed().also { update("insert into role_assignment (user_id, role) values (?, ?)", it, role.name) }
            }
        val kept = listOf(confirmed, signedIn, withSession, oncePressed, locked) + staff

        service(due.plus(Duration.ofDays(400))).run()
        kept.map { status(it) }.count { it == "deleted" } shouldBe 0
        kept.flatMap { id -> audit.filter { it.owner == id.toString() } }.shouldBeEmpty()
    }

    @Test
    fun `an account with a firm membership, also an ended one, or an open invitation is never deleted`() {
        val time = Timestamp.from(made)
        val firm = UUID.randomUUID()
        val founder = createUser().first
        update(
            "insert into firm (id, name, created_by, created_at, updated_at) values (?, 'Test firm', ?, ?, ?)",
            firm,
            founder,
            time,
            time,
        )
        val members =
            listOf("active", "inactive").map { state ->
                unconfirmed().also {
                    update(
                        "insert into membership (id, firm_id, user_id, roles, status, joined_at) values (?, ?, ?, array['assistant'], ?, ?)",
                        UUID.randomUUID(),
                        firm,
                        it,
                        state,
                        time,
                    )
                }
            }
        val later = Timestamp.from(due.plus(Duration.ofDays(7)))
        val byFirm = newEmail()
        val byClient = newEmail()
        val toPortal = newEmail()
        val invited = listOf(byFirm, byClient, toPortal).map { unconfirmed(it) }
        update(
            "insert into firm_invitation (id, firm_id, email_hash, code_hash, roles, status, expires_at, created_by, created_at) " +
                "values (?, ?, ?, ?, array['assistant'], 'open', ?, ?, ?)",
            UUID.randomUUID(),
            firm,
            EmailHashes.of(byFirm),
            UUID.randomUUID().toString(),
            later,
            founder,
            time,
        )
        update(
            "insert into contact_invitation (id, firm_id, portal_access_id, email_hash, code_hash, status, expires_at, created_by, " +
                "created_at) values (?, ?, ?, ?, ?, 'open', ?, ?, ?)",
            UUID.randomUUID(),
            firm,
            UUID.randomUUID(),
            EmailHashes.of(toPortal),
            UUID.randomUUID().toString(),
            later,
            founder,
            time,
        )
        update(
            "insert into delegation_invitation (id, client_user_id, accountant_email_hash, code_hash, scopes, tax_years, " +
                "grant_expires_at, expires_at, status, created_at) values (?, ?, ?, ?, array['case:read'], array[2025], ?, ?, 'open', ?)",
            UUID.randomUUID(),
            founder,
            EmailHashes.of(byClient),
            UUID.randomUUID().toString(),
            later,
            later,
            time,
        )

        service(due).run()
        (members + invited).forEach { status(it) shouldBe "active" }

        // once the invitations ran out they hold nothing back; the memberships still do
        service(due.plus(Duration.ofDays(8))).run()
        invited.forEach { status(it) shouldBe "deleted" }
        members.forEach { status(it) shouldBe "active" }
    }

    @Test
    fun `a resent link keeps the account while it can be used, and an hour more`() {
        val id = unconfirmed()
        val resentUntil = due.plus(Duration.ofHours(23))
        linkEnds(id, resentUntil)
        service(due).run()
        service(resentUntil.plus(Duration.ofMinutes(59))).run()
        status(id) shouldBe "active"
        service(resentUntil.plus(Duration.ofMinutes(61))).run()
        status(id) shouldBe "deleted"
    }

    @Test
    fun `a sign-up with the address on the last day sends a link the deletion respects, and the confirmation then wins`() {
        val email = newEmail()
        val id = unconfirmed(email)
        update("update one_time_token set created_at = ? where user_id = ?", Timestamp.from(made), id)
        signUp(email).andExpect { status { isAccepted() } }
        service(due).run()
        status(id) shouldBe "active"
        confirm(notifier.tokenFor(email)).andExpect { status { is2xxSuccessful() } }
        service(due.plus(Duration.ofDays(60))).run()
        status(id) shouldBe "active"
        users.findById(id)!!.emailVerified shouldBe true
    }

    @Test
    fun `an account somebody is confirming or resending right now is skipped`() {
        val id = unconfirmed()
        TransactionTemplate(transactions).execute {
            users.lockUnconfirmed(id) shouldBe true
            // another connection, as another replica would run it
            CompletableFuture.supplyAsync { service(due).run() }.get(WAIT, TimeUnit.SECONDS).skipped shouldBe 1
        }
        status(id) shouldBe "active"
        service(due).run()
        status(id) shouldBe "deleted"
    }

    @Test
    fun `a sign-up that waits for the deletion makes a new account, not a link to a deleted one`() {
        val email = newEmail()
        val id = unconfirmed(email)
        val signUp =
            TransactionTemplate(transactions).execute {
                accounts.lockDue(id, made, due) shouldBe true
                val waiting = CompletableFuture.runAsync { userService.register(email, PASSWORD) }
                erasure.erase(erasureRows.find(id)!!, due)
                waiting
            }!!
        signUp.get(WAIT, TimeUnit.SECONDS)
        status(id) shouldBe "deleted"
        val fresh = userId(email)
        fresh shouldNotBe id
        notifier.sent.last { it.email == email }.userId shouldBe fresh
    }

    @Test
    fun `an old link cannot bring a deleted account back, and nothing is sent to one`() {
        val email = newEmail()
        val id = unconfirmed(email)
        val token = notifier.tokenFor(email)
        val mails = mailsTo(id)
        service(due).run()
        confirm(token).andExpect { status { isBadRequest() } }
        users.markVerified(id) shouldBe false
        userService.resendVerification(id, email)
        mailsTo(id) shouldBe mails
        status(id) shouldBe "deleted"
    }

    @Test
    fun `without an audit record nothing is deleted, and the next run tries again`() {
        val id = unconfirmed()
        service(due) { if (it.owner == id.toString()) error("audit store away") }.run()
        status(id) shouldBe "active"
        deletedEvents(id) shouldBe 0
        service(due).run()
        status(id) shouldBe "deleted"
    }

    @Test
    fun `the job does nothing while the flag is off`() {
        val id = unconfirmed()
        UnconfirmedAccountPurgeJob(service(due), flags { false }).tick()
        status(id) shouldBe "active"
        UnconfirmedAccountPurgeJob(service(due), flags { it == FeatureFlags.UNCONFIRMED_PURGE }).tick()
        status(id) shouldBe "deleted"
    }

    @Test
    fun `a period shorter than a confirmation link lives is refused`() {
        assertThrows<IllegalArgumentException> { UnconfirmedPurgeSettings(periodDays = 1) }
        assertThrows<IllegalArgumentException> { UnconfirmedPurgeSettings(batchSize = 0) }
    }

    private fun flags(on: (String) -> Boolean) =
        object : FeatureFlags {
            override fun enabled(key: String) = on(key)
        }

    private companion object {
        const val WAIT = 30L
    }
}
