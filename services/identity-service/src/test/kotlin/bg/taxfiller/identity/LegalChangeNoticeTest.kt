package bg.taxfiller.identity

import bg.taxfiller.identity.entity.NoticeRecipientEntity
import bg.taxfiller.identity.event.NotifyLegalChangeNotifier
import bg.taxfiller.identity.model.ConsentCatalogue
import bg.taxfiller.identity.model.ConsentPurpose
import bg.taxfiller.identity.model.ConsentStatus
import bg.taxfiller.identity.model.LegalDocument
import bg.taxfiller.identity.repository.AdminUserRepository
import bg.taxfiller.identity.repository.ConsentRepository
import bg.taxfiller.identity.repository.LegalChangeNoticeRepository
import bg.taxfiller.identity.service.ConsentNoticeAudience
import bg.taxfiller.identity.service.ConsentService
import bg.taxfiller.identity.service.LegalChangeNoticeService
import bg.taxfiller.identity.service.LegalChangeNotifier
import bg.taxfiller.identity.service.LegalNoticeSettings
import bg.taxfiller.messaging.CommandPublisher
import bg.taxfiller.messaging.EmailRequested
import io.kotest.matchers.collections.shouldContain
import io.kotest.matchers.collections.shouldNotContain
import io.kotest.matchers.shouldBe
import io.kotest.matchers.string.shouldHaveLength
import io.kotest.matchers.string.shouldStartWith
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.http.MediaType
import org.springframework.test.web.servlet.post
import org.springframework.transaction.PlatformTransactionManager
import java.sql.Timestamp
import java.time.LocalDate
import java.time.ZoneId
import java.util.UUID

/**
 * V07: the `terms_changed` e-mail goes 14 days before a version applies (every version of the terms, a material one of the
 * privacy notice), to accounts that have not accepted it,
 * once per account, document and version. The clock is the test's own; the version is new per test, so the accounts of
 * other tests in the shared schema are told about a version nobody else uses.
 */
class LegalChangeNoticeTest : IdentityTestBase() {
    @Autowired lateinit var notices: LegalChangeNoticeRepository

    @Autowired lateinit var transactions: PlatformTransactionManager

    @Autowired lateinit var consentRecords: ConsentRepository

    @Autowired lateinit var adminUsers: AdminUserRepository

    private val effective = LocalDate.of(2027, 3, 1)

    private class Capture(
        var failFor: UUID? = null,
    ) : LegalChangeNotifier {
        val sent = mutableListOf<Pair<UUID, String>>()

        override fun newVersion(
            recipient: NoticeRecipientEntity,
            document: String,
            version: String,
            effective: LocalDate,
        ) {
            if (recipient.userId == failFor) throw java.io.IOException("publish failed")
            sent.add(recipient.userId to "$document:$version:$effective")
        }
    }

    private fun terms(
        version: String,
        material: Boolean = true,
        key: String = "terms",
    ) = LegalDocument(
        key,
        "terms-of-service",
        version,
        effective,
        listOf("bg", "en"),
        material,
        if (material) emptyList() else listOf("draft"),
    )

    private fun service(
        document: LegalDocument,
        notifier: Capture,
        clock: MutableClock,
    ): LegalChangeNoticeService {
        val catalogue = ConsentCatalogue { listOf(ConsentPurpose("terms", document.version, true, false, document)) }
        val audiences = listOf(ConsentNoticeAudience(catalogue, notices))
        return LegalChangeNoticeService(notices, audiences, notifier, transactions, clock, LegalNoticeSettings())
    }

    private fun on(day: LocalDate) = MutableClock(day.atTime(9, 0).atZone(ZoneId.of("Europe/Sofia")).toInstant())

    private fun newVersion() = "v07-${UUID.randomUUID().toString().take(8)}"

    private fun accepted(
        id: UUID,
        version: String,
    ) {
        jdbc
            .sql(
                "insert into consent_record (user_id, purpose, version, decision, channel, decided_at) " +
                    "values (?, 'terms', ?, 'given', 'web', ?)",
            ).params(id, version, Timestamp.from(clock.instant()))
            .update()
    }

    @Test
    fun `nothing goes before the 14 days, every verified account is told once on the first day, none after the date`() {
        val version = newVersion()
        val (user, _) = createUser()
        val notifier = Capture()
        service(terms(version), notifier, on(effective.minusDays(15))).sendDue() shouldBe 0
        notifier.sent.map { it.first } shouldNotContain user

        service(terms(version), notifier, on(effective.minusDays(14))).sendDue()
        notifier.sent shouldContain (user to "terms:$version:$effective")

        val before = notifier.sent.size
        service(terms(version), notifier, on(effective.minusDays(13))).sendDue() shouldBe 0
        service(terms(version), notifier, on(effective)).sendDue() shouldBe 0
        notifier.sent.size shouldBe before
        jdbc
            .sql("select count(*) from legal_change_notice where user_id = ? and document = 'terms' and version = ?")
            .params(user, version)
            .query(Int::class.java)
            .single() shouldBe 1
    }

    @Test
    fun `a version published late is announced at once, but never after the day it applies`() {
        val (user, _) = createUser()
        val late = Capture()
        service(terms(newVersion()), late, on(effective.minusDays(3))).sendDue()
        late.sent.map { it.first } shouldContain user

        val after = Capture()
        service(terms(newVersion()), after, on(effective.plusDays(1))).sendDue() shouldBe 0
        after.sent shouldBe emptyList()
    }

    @Test
    fun `V16 an account told late is told the day 14 days after its e-mail, and asked to accept after its month`() {
        val version = newVersion()
        val (user, _) = createUser()
        accepted(user, "older")
        val notifier = Capture()
        val told = effective.minusDays(3)
        service(terms(version), notifier, on(told)).sendDue()
        notifier.sent shouldContain (user to "terms:$version:${told.plusDays(14)}")

        status(user, version, effective).appliesOn shouldBe told.plusDays(14)
        asked(user, version, effective) shouldBe false
        asked(user, version, told.plusMonths(1)) shouldBe false
        asked(user, version, told.plusMonths(1).plusDays(1)) shouldBe true
    }

    /** Whether [user] is asked on [day] to accept [version], through the consent service with the notices on record. */
    private fun asked(
        user: UUID,
        version: String,
        day: LocalDate,
    ): Boolean = status(user, version, day).requiresAcceptance

    private fun status(
        user: UUID,
        version: String,
        day: LocalDate,
    ): ConsentStatus {
        val catalogue = ConsentCatalogue { listOf(ConsentPurpose("terms", version, true, false, terms(version))) }
        return ConsentService(consentRecords, adminUsers, catalogue, on(day), notices) { _, _, _, _, _ -> }
            .overview(user)
            .purposes
            .single()
    }

    @Test
    fun `V16 the e-mail carries the day, the text and the page where the contract is ended`() {
        val published = mutableListOf<EmailRequested>()
        val publisher =
            object : CommandPublisher {
                override fun publish(
                    subject: String,
                    messageId: String,
                    data: ByteArray,
                ) {
                    published.add(json.readValue(data, EmailRequested::class.java))
                }
            }
        val recipient = NoticeRecipientEntity(UUID.fromString("0f8fad5b-d9cb-469f-a165-70867728950e"), "someone@example.test")
        NotifyLegalChangeNotifier(publisher, json, props).newVersion(recipient, "terms", "2027-03", effective)
        val command = published.single()
        command.template shouldBe "terms_changed"
        command.params shouldBe
            mapOf(
                "date" to effective.toString(),
                "link" to "${props.publicBaseUrl}/legal/terms",
                "close_link" to "${props.publicBaseUrl}/account",
            )
    }

    @Test
    fun `a version of the terms that is not material is announced once too, and nobody is asked to accept it`() {
        val version = newVersion()
        val (user, _) = createUser()
        accepted(user, "draft")
        val document = terms(version, material = false)
        val notifier = Capture()
        service(document, notifier, on(effective.minusDays(15))).sendDue() shouldBe 0
        service(document, notifier, on(effective.minusDays(14))).sendDue()
        service(document, notifier, on(effective.minusDays(13))).sendDue() shouldBe 0
        notifier.sent.filter { it.first == user } shouldBe listOf(user to "terms:$version:$effective")

        val catalogue = ConsentCatalogue { listOf(ConsentPurpose("terms", version, true, false, document)) }
        val status =
            ConsentService(consentRecords, adminUsers, catalogue, on(effective.plusDays(1)), notices) { _, _, _, _, _ -> }
                .overview(user)
                .purposes
                .single()
        status.requiresAcceptance shouldBe false
        status.appliesOn shouldBe effective
    }

    @Test
    fun `an account that accepted the version, an unverified one and a privacy notice that is not material get nothing`() {
        val version = newVersion()
        val (acceptedUser, _) = createUser()
        accepted(acceptedUser, version)
        val unverified = registerOnly()
        val notifier = Capture()
        service(terms(version), notifier, on(effective.minusDays(10))).sendDue()
        notifier.sent.map { it.first } shouldNotContain acceptedUser
        notifier.sent.map { it.first } shouldNotContain unverified

        val minor = Capture()
        service(terms(newVersion(), material = false, key = "privacy"), minor, on(effective.minusDays(10))).sendDue() shouldBe 0
        minor.sent shouldBe emptyList()
    }

    @Test
    fun `a failed publish leaves the account due and the next run tells it`() {
        val version = newVersion()
        val (user, _) = createUser()
        val notifier = Capture(failFor = user)
        service(terms(version), notifier, on(effective.minusDays(7))).sendDue()
        notifier.sent.map { it.first } shouldNotContain user

        notifier.failFor = null
        repeat(MAX_RUNS) { service(terms(version), notifier, on(effective.minusDays(7))).sendDue() }
        notifier.sent.count { it.first == user } shouldBe 1
    }

    @Test
    fun `the message id is the same for the same account, document and version`() {
        val recipient = NoticeRecipientEntity(UUID.fromString("0f8fad5b-d9cb-469f-a165-70867728950e"), "someone@example.test")
        val id = NotifyLegalChangeNotifier.messageId(recipient, "terms", "2027-03")
        id shouldStartWith "terms_changed-"
        id shouldHaveLength "terms_changed-".length + 32
        NotifyLegalChangeNotifier.messageId(recipient, "terms", "2027-03") shouldBe id
        (NotifyLegalChangeNotifier.messageId(recipient, "terms", "2027-04") == id) shouldBe false
    }

    private fun registerOnly(): UUID {
        val email = newEmail()
        mvc.post("/v1/users") {
            contentType = MediaType.APPLICATION_JSON
            content = json.writeValueAsString(mapOf("email" to email, "password" to PASSWORD, "acceptTerms" to true))
        }
        return userId(email)
    }

    private companion object {
        /** A failed run stops after its batch; the shared schema may hold more accounts than one batch. */
        const val MAX_RUNS = 50
    }
}
