package bg.taxfiller.identity

import bg.taxfiller.identity.entity.LegalAcceptanceEntity
import bg.taxfiller.identity.entity.NoticeRecipientEntity
import bg.taxfiller.identity.event.NotifyLegalChangeNotifier
import bg.taxfiller.identity.model.AcceptanceStatus
import bg.taxfiller.identity.model.AcceptedDocument
import bg.taxfiller.identity.model.FirmCaller
import bg.taxfiller.identity.model.LegalCatalogue
import bg.taxfiller.identity.model.LegalDocument
import bg.taxfiller.identity.model.LegalText
import bg.taxfiller.identity.repository.AccountantProfileRepository
import bg.taxfiller.identity.repository.LegalAcceptanceRepository
import bg.taxfiller.identity.repository.LegalChangeNoticeRepository
import bg.taxfiller.identity.repository.MembershipRepository
import bg.taxfiller.identity.service.AccountantNoticeAudience
import bg.taxfiller.identity.service.LegalAcceptanceService
import bg.taxfiller.identity.service.LegalChangeNoticeService
import bg.taxfiller.identity.service.LegalChangeNotifier
import bg.taxfiller.identity.service.LegalNoticeSettings
import bg.taxfiller.identity.service.NoticeAudience
import bg.taxfiller.messaging.CommandPublisher
import bg.taxfiller.messaging.EmailRequested
import bg.taxfiller.security.Role
import io.kotest.matchers.collections.shouldBeEmpty
import io.kotest.matchers.collections.shouldContain
import io.kotest.matchers.collections.shouldContainExactlyInAnyOrder
import io.kotest.matchers.shouldBe
import io.kotest.matchers.string.shouldStartWith
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.transaction.PlatformTransactionManager
import java.time.LocalDate
import java.time.ZoneId
import java.util.UUID

/**
 * V46: a new version of the accountant terms or the data processing addendum is announced 30 days ahead to a firm's partners
 * and to individual accountants, and is asked for only from the day it applies to them. Own clock and a new version per
 * test, so the accounts of other tests in the shared schema are told about versions nobody else uses.
 */
class AccountantNoticeTest : FirmTestBase() {
    @Autowired lateinit var notices: LegalChangeNoticeRepository

    @Autowired lateinit var acceptances: LegalAcceptanceRepository

    @Autowired lateinit var memberships: MembershipRepository

    @Autowired lateinit var profiles: AccountantProfileRepository

    @Autowired lateinit var transactions: PlatformTransactionManager

    @Autowired lateinit var audiences: List<NoticeAudience>

    private val effective = LocalDate.of(2027, 6, 1)

    /** Both accountant documents at one new version. */
    private inner class Published(
        val version: String = "v46-${UUID.randomUUID().toString().take(8)}",
        val material: Boolean = true,
        val stillAccepted: List<String> = emptyList(),
    ) : LegalCatalogue {
        override fun languages() = listOf("bg", "en")

        override fun documents(): List<LegalDocument> =
            LegalDocument.ACCOUNTANT_DOCUMENTS.map { LegalDocument(it, it, version, effective, languages(), material, stillAccepted) }

        override fun text(
            key: String,
            language: String,
        ): LegalText? = null
    }

    private class Capture : LegalChangeNotifier {
        val sent = mutableListOf<Triple<UUID, String, LocalDate>>()

        override fun newVersion(
            recipient: NoticeRecipientEntity,
            document: String,
            version: String,
            effective: LocalDate,
        ) {
            sent.add(Triple(recipient.userId, document, effective))
        }

        fun to(user: UUID) = sent.filter { it.first == user }.map { it.second to it.third }
    }

    private fun on(day: LocalDate) = MutableClock(day.atTime(9, 0).atZone(ZoneId.of("Europe/Sofia")).toInstant())

    private fun run(
        published: Published,
        day: LocalDate,
    ): Capture {
        val capture = Capture()
        val audience = listOf(AccountantNoticeAudience(published, notices))
        LegalChangeNoticeService(notices, audience, capture, transactions, on(day), LegalNoticeSettings()).sendDue()
        return capture
    }

    private fun service(
        published: Published,
        day: LocalDate,
    ) = LegalAcceptanceService(acceptances, notices, published, memberships, profiles, on(day))

    private fun firmStatus(
        published: Published,
        firm: String,
        day: LocalDate,
    ): List<AcceptanceStatus> = service(published, day).ofFirm(UUID.fromString(firm))

    private fun acceptOwn(
        user: UUID,
        version: String,
    ) = acceptances.append(LegalAcceptanceEntity(null, user, LegalDocument.ACCOUNTANT_TERMS, version, clock.instant()))

    private val both = LegalDocument.ACCOUNTANT_DOCUMENTS

    @Test
    fun `partners hear of both documents and accountants of the terms, once, from 30 days before and not sooner`() {
        val partner = accountWithSecondFactor(Role.ACCOUNTANT)
        val firm = createFirm(partner)
        val (assistant, email) = createUser()
        join(partner, firm, assistant, email, "assistant")
        val (accountant, _) = createUser(Role.ACCOUNTANT)
        val (person, _) = createUser()
        val published = Published()

        run(published, effective.minusDays(31)).sent.shouldBeEmpty()
        val first = run(published, effective.minusDays(30))
        first.to(partner.id) shouldContainExactlyInAnyOrder both.map { it to effective }
        first.to(accountant) shouldBe listOf(LegalDocument.ACCOUNTANT_TERMS to effective)
        first.to(assistant).shouldBeEmpty()
        first.to(person).shouldBeEmpty()
        run(published, effective.minusDays(29)).sent.shouldBeEmpty()
    }

    @Test
    fun `a firm told late is asked no sooner than 30 days after the e-mail, and never locked out before`() {
        val partner = accountWithSecondFactor(Role.ACCOUNTANT)
        val firm = createFirm(partner)
        val published = Published()
        val told = effective.minusDays(5)
        run(published, told).to(partner.id) shouldContain (LegalDocument.ACCOUNTANT_TERMS to told.plusDays(30))

        firmStatus(published, firm, told.plusDays(29)).forEach {
            it.appliesOn shouldBe told.plusDays(30)
            it.requiresAcceptance shouldBe false
        }
        firmStatus(published, firm, told.plusDays(30)).all { it.requiresAcceptance } shouldBe true
    }

    @Test
    fun `a partner accepts the new version ahead of its day and the firm is then not told`() {
        val partner = accountWithSecondFactor(Role.ACCOUNTANT)
        val firm = createFirm(partner)
        val published = Published()
        val day = effective.minusDays(40)
        val caller = FirmCaller(partner.id, UUID.fromString(firm), setOf("partner"))
        service(published, day).acceptForFirm(caller, both.map { AcceptedDocument(it, published.version) })
        acceptOwn(partner.id, published.version)

        run(published, effective.minusDays(20)).to(partner.id).shouldBeEmpty()
        firmStatus(published, firm, effective).none { it.requiresAcceptance } shouldBe true
        // the earlier acceptance stays on record
        acceptances.allBy(partner.id).count { it.firmId != null } shouldBe 4
    }

    @Test
    fun `a version that is not material asks nobody and mails nobody`() {
        val partner = accountWithSecondFactor(Role.ACCOUNTANT)
        val firm = createFirm(partner)
        val published = Published(material = false, stillAccepted = listOf(legalCatalogue.document("accountant-terms")!!.version))
        run(published, effective.minusDays(10)).sent.shouldBeEmpty()
        firmStatus(published, firm, effective.plusDays(1)).none { it.requiresAcceptance } shouldBe true
    }

    @Test
    fun `someone who is no longer a partner or an accountant is not told`() {
        val (rejected, _) = createUser(Role.ACCOUNTANT)
        jdbc.sql("update accountant_profile set status = 'rejected' where user_id = ?").param(rejected).update()
        val (downgraded, _) = createUser(Role.ACCOUNTANT)
        jdbc
            .sql("update accountant_profile set status = 'suspended', decision_reason = 'downgraded_by_user' where user_id = ?")
            .param(downgraded)
            .update()
        val run = run(Published(), effective.minusDays(30))
        run.to(rejected).shouldBeEmpty()
        run.to(downgraded).shouldBeEmpty()
    }

    @Test
    fun `the running service tells both kinds of readers, and the accountant mail has its own template`() {
        audiences.flatMap { it.documents() }.map { it.key } shouldContainExactlyInAnyOrder both + listOf("terms", "privacy")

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
        NotifyLegalChangeNotifier(publisher, json, props).newVersion(recipient, "data-processing-addendum", "2027-06", effective)
        val command = published.single()
        command.template shouldBe "accountant_terms_changed"
        command.messageId shouldStartWith "accountant_terms_changed-"
        command.params shouldBe
            mapOf("date" to effective.toString(), "link" to "${props.publicBaseUrl}/legal/data-processing-addendum")
    }
}
