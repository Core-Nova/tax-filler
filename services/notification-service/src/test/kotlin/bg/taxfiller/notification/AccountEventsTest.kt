package bg.taxfiller.notification

import bg.taxfiller.messaging.Event
import bg.taxfiller.notification.client.ContactPoints
import bg.taxfiller.notification.event.AccountEventListener
import bg.taxfiller.notification.event.CaseMailListener
import bg.taxfiller.notification.event.NotifyRequestedListener
import bg.taxfiller.notification.mapper.AccountEventMapper
import bg.taxfiller.notification.model.AccountEventKind
import bg.taxfiller.notification.model.AccountKeys
import bg.taxfiller.notification.model.Audience
import bg.taxfiller.notification.model.CaseMailKind
import bg.taxfiller.notification.model.Catalogue
import bg.taxfiller.notification.model.Channel
import bg.taxfiller.notification.model.ChannelSetting
import bg.taxfiller.notification.model.NoticeCommand
import bg.taxfiller.notification.model.NoticeRefusal
import bg.taxfiller.notification.model.PreferenceChange
import bg.taxfiller.notification.model.TemplateLocale
import bg.taxfiller.notification.repository.CatalogueRepository
import bg.taxfiller.notification.service.DeviceTokenService
import bg.taxfiller.notification.service.InboxService
import bg.taxfiller.notification.service.NoticeRenderer
import bg.taxfiller.notification.service.PreferenceService
import bg.taxfiller.notification.service.TaxDataWords
import com.fasterxml.jackson.databind.ObjectMapper
import io.kotest.matchers.collections.shouldBeEmpty
import io.kotest.matchers.collections.shouldHaveSize
import io.kotest.matchers.shouldBe
import io.kotest.matchers.string.shouldContain
import io.kotest.matchers.string.shouldNotContain
import org.junit.jupiter.api.AfterEach
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.context.annotation.Import
import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.test.context.DynamicPropertyRegistry
import org.springframework.test.context.DynamicPropertySource
import java.util.UUID

/**
 * O05: notices to a person's own account from `user.verified`, `document.extracted`, `identity.grant.created.v1`,
 * `identity.grant.revoked.v1` and `case.awaiting_approval`. One consumer path, one notice per event however often it is
 * delivered, the account's own channel settings and the flag respected, the right side told, and nothing personal in
 * any rendered text, record or log.
 */
@SpringBootTest(properties = ["taxfiller.notification.nats.enabled=false"])
@Import(TestBeans::class, NoticeTestBeans::class)
class AccountEventsTest {
    companion object {
        @JvmStatic
        @DynamicPropertySource
        fun database(registry: DynamicPropertyRegistry) {
            registry.add("spring.datasource.url") { TestDatabase.url }
            registry.add("spring.flyway.default-schema") { TestDatabase.schema }
        }

        const val ACCOUNT_FLAG = "notifications.account_events"
    }

    @Autowired lateinit var listener: AccountEventListener

    @Autowired lateinit var caseListener: CaseMailListener

    @Autowired lateinit var notifyListener: NotifyRequestedListener

    @Autowired lateinit var preferences: PreferenceService

    @Autowired lateinit var devices: DeviceTokenService

    @Autowired lateinit var inbox: InboxService

    @Autowired lateinit var catalogue: CatalogueRepository

    @Autowired lateinit var directory: FakeDirectory

    @Autowired lateinit var email: CapturingEmailSender

    @Autowired lateinit var push: FakePushSender

    @Autowired lateinit var flags: FakeFlags

    @Autowired lateinit var metrics: FakeMetrics

    @Autowired lateinit var jdbc: JdbcClient

    @Autowired lateinit var json: ObjectMapper

    @BeforeEach
    fun reset() {
        flags.on = true
        flags.off.clear()
    }

    @AfterEach
    fun drain() {
        jdbc.sql("update notification_delivery set status = 'skipped' where status in ('scheduled', 'retrying', 'sending')").update()
    }

    /** A person with a made-up `.test` address and one registered phone. */
    private fun person(): UUID {
        val id = UUID.randomUUID()
        directory.points[id] = ContactPoints("person-${id.toString().take(8)}@example.test", null)
        devices.register(id, NoticeRoutingTest.tokenOf(id), "ios")
        return id
    }

    private fun addressOf(person: UUID) = directory.points.getValue(person).email!!

    private fun feed(
        kind: AccountEventKind,
        payload: Map<String, Any?>,
    ) = listener.onEvent(kind, Event(kind.subject, json.writeValueAsBytes(payload), null, 1))

    private fun verified(
        user: UUID,
        eventId: UUID = UUID.randomUUID(),
    ) = feed(AccountEventKind.VERIFIED, mapOf("eventId" to eventId.toString(), "userId" to user.toString(), "method" to "password"))

    private fun extracted(
        owner: UUID,
        document: UUID = UUID.randomUUID(),
    ): UUID {
        // the scanner's payload as it is today: no eventId, fields with values that must never reach a notice
        val fields = listOf(mapOf("key" to "employer", "value" to "Secret Employer Ltd", "confidence" to 0.98))
        feed(
            AccountEventKind.DOCUMENT_READ,
            mapOf(
                "documentId" to document.toString(),
                "ownerId" to owner.toString(),
                "caseId" to "case-1",
                "taxYear" to 2026,
                "actorId" to owner.toString(),
                "status" to "done",
                "docType" to "bg.employment_income",
                "fields" to fields,
            ),
        )
        return document
    }

    private fun granted(
        client: UUID,
        accountant: UUID,
        eventId: UUID = UUID.randomUUID(),
        grant: UUID = UUID.randomUUID(),
        granteeKind: String = "accountant",
    ) = feed(
        AccountEventKind.GRANT_CREATED,
        mapOf(
            "granteeKind" to granteeKind,
            "eventId" to eventId.toString(),
            "grantId" to grant.toString(),
            "clientUserId" to client.toString(),
            "accountantUserId" to accountant.toString(),
            "scopes" to listOf("case:read"),
            "taxYears" to listOf(2026),
            "countries" to listOf("BG"),
            "expiresAt" to "2027-12-31T00:00:00Z",
        ),
    )

    private fun revoked(
        client: UUID,
        accountant: UUID,
        by: UUID?,
        eventId: UUID = UUID.randomUUID(),
        granteeKind: String = "accountant",
    ) = feed(
        AccountEventKind.GRANT_REVOKED,
        mapOf(
            "granteeKind" to granteeKind,
            "eventId" to eventId.toString(),
            "grantId" to UUID.randomUUID().toString(),
            "clientUserId" to client.toString(),
            "accountantUserId" to accountant.toString(),
            "reason" to if (by == null) "expired" else "revoked",
            "revokedBy" to by?.toString(),
            "expiresAt" to "2027-12-31T00:00:00Z",
        ),
    )

    private fun approval(
        taxpayer: UUID,
        actor: UUID = UUID.randomUUID(),
        eventId: UUID = UUID.randomUUID(),
    ) = caseListener.onEvent(
        CaseMailKind.AWAITING_APPROVAL,
        Event(
            "case.awaiting_approval",
            json.writeValueAsBytes(
                mapOf(
                    "eventId" to eventId.toString(),
                    "caseId" to UUID.randomUUID().toString(),
                    "taxYear" to 2026,
                    "taxpayerId" to taxpayer.toString(),
                    "actorId" to actor.toString(),
                    "version" to 3,
                ),
            ),
            null,
            1,
        ),
    )

    /** The keys and channels recorded for an account. */
    private fun records(account: UUID): Set<String> =
        jdbc
            .sql("select event_key, channel, status from notification_delivery where account_id = ?")
            .param(account)
            .query { rs, _ -> "${rs.getString("event_key")}/${rs.getString("channel")}/${rs.getString("status")}" }
            .list()
            .toSet()

    private fun keys(account: UUID): Set<String> = records(account).map { it.substringBefore('/') }.toSet()

    @Test
    fun `a verified account gets an in-app notice and nothing else by default`() {
        val user = person()
        verified(user)
        records(user) shouldBe setOf("account.verified/in_app/sent")
        email.to(addressOf(user)).shouldBeEmpty()
    }

    @Test
    fun `a document read tells its owner in-app and by push, with a deep link and no document content`() {
        val owner = person()
        val document = extracted(owner)
        records(owner) shouldBe setOf("document.read/in_app/sent", "document.read/push/sent")
        val message = push.sent.last()
        message.data["url"]!! shouldBe "taxfiller://documents/$document/check"
        listOf(message.title, message.body).joinToString(" ") shouldNotContain "Secret"
        inbox
            .list(owner, 10)
            .single()
            .notice.path shouldBe "/documents/$document/check"
    }

    @Test
    fun `access granted tells both sides, each their own key`() {
        val client = person()
        val accountant = person()
        granted(client, accountant)
        records(client) shouldBe
            setOf("delegation.granted/in_app/sent", "delegation.granted/push/sent", "delegation.granted/email/sent")
        records(accountant) shouldBe
            setOf(
                "delegation.granted_delegate/in_app/sent",
                "delegation.granted_delegate/push/sent",
                "delegation.granted_delegate/email/sent",
            )
        email.to(addressOf(client)).single().html shouldContain "http://localhost:8082/delegations"
        email.to(addressOf(accountant)).single().html shouldContain "http://localhost:8082/accountant/clients"
    }

    @Test
    fun `a grant to a firm tells the client only, never the member the event names`() {
        val (client, partner) = person() to person()
        granted(client, partner, granteeKind = "firm")
        keys(client) shouldBe setOf("delegation.granted")
        keys(partner) shouldBe emptySet()
        email.to(addressOf(partner)).shouldBeEmpty()

        revoked(client, partner, by = null, granteeKind = "firm")
        keys(partner) shouldBe emptySet()
        keys(client) shouldBe setOf("delegation.granted", "delegation.revoked")
        val (other, member) = person() to person()
        revoked(other, member, by = other, granteeKind = "firm")
        keys(other) shouldBe emptySet()
        keys(member) shouldBe emptySet()
    }

    @Test
    fun `a grant the client ended tells only the accountant, one the accountant ended tells only the client, expiry both`() {
        val (c1, a1) = person() to person()
        revoked(c1, a1, by = c1)
        keys(c1) shouldBe emptySet()
        keys(a1) shouldBe setOf("delegation.revoked_delegate")

        val (c2, a2) = person() to person()
        revoked(c2, a2, by = a2)
        keys(c2) shouldBe setOf("delegation.revoked")
        keys(a2) shouldBe emptySet()

        val (c3, a3) = person() to person()
        revoked(c3, a3, by = null)
        keys(c3) shouldBe setOf("delegation.revoked")
        keys(a3) shouldBe setOf("delegation.revoked_delegate")
    }

    @Test
    fun `a return sent for approval tells the client in-app and by push, not for their own move`() {
        val client = person()
        approval(client)
        records(client) shouldBe setOf("case.approval_requested/in_app/sent", "case.approval_requested/push/sent")
        push.sent.last().data["url"]!! shouldBe "taxfiller://approval"

        val own = person()
        approval(own, actor = own)
        records(own).shouldBeEmpty()
    }

    @Test
    fun `a redelivered event makes one notice per channel, however often it comes`() {
        val user = person()
        val event = UUID.randomUUID()
        repeat(3) { verified(user, event) }
        records(user) shouldHaveSize 1

        val owner = person()
        val document = UUID.randomUUID()
        repeat(2) { extracted(owner, document) }
        records(owner) shouldHaveSize 2

        val client = person()
        val accountant = person()
        val grant = UUID.randomUUID()
        val grantEvent = UUID.randomUUID()
        repeat(2) { granted(client, accountant, grantEvent, grant) }
        records(client) shouldHaveSize 3
        email.to(addressOf(client)) shouldHaveSize 1

        val taxpayer = person()
        val approvalEvent = UUID.randomUUID()
        repeat(2) { approval(taxpayer, eventId = approvalEvent) }
        records(taxpayer) shouldHaveSize 2
    }

    @Test
    fun `a channel the person switched off sends nothing and is not recorded, one they switched on is sent`() {
        val client = person()
        preferences.update(
            client,
            PreferenceChange(
                null,
                false,
                null,
                listOf(
                    ChannelSetting("delegation.granted", Channel.EMAIL, false),
                    ChannelSetting("delegation.granted", Channel.PUSH, false),
                    ChannelSetting("document.read", Channel.EMAIL, true),
                ),
            ),
        )
        granted(client, UUID.randomUUID())
        records(client) shouldBe setOf("delegation.granted/in_app/sent")
        email.to(addressOf(client)).shouldBeEmpty()

        extracted(client)
        email.to(addressOf(client)).single().subject shouldBe "Прочетохме документ"
    }

    @Test
    fun `everything switched off sends nothing at all`() {
        val owner = person()
        preferences.update(
            owner,
            PreferenceChange(
                null,
                false,
                null,
                listOf(
                    ChannelSetting("document.read", Channel.IN_APP, false),
                    ChannelSetting("document.read", Channel.PUSH, false),
                ),
            ),
        )
        val before = push.sent.size
        extracted(owner)
        records(owner).shouldBeEmpty()
        push.sent.size shouldBe before
    }

    @Test
    fun `the language of the account chooses the text`() {
        val owner = person()
        preferences.update(owner, PreferenceChange(TemplateLocale.EN, false, null, emptyList()))
        extracted(owner)
        push.sent.last().title shouldBe "We read a document"
        val other = person()
        extracted(other)
        push.sent.last().title shouldBe "Прочетохме документ"
    }

    @Test
    fun `with the account flag off the events are counted and nothing is made`() {
        flags.off.add(ACCOUNT_FLAG)
        val before = metrics.refusedCount(NoticeRefusal.FLAG_OFF)
        val user = person()
        verified(user)
        val client = person()
        granted(client, person())
        records(user).shouldBeEmpty()
        records(client).shouldBeEmpty()
        metrics.refusedCount(NoticeRefusal.FLAG_OFF) shouldBe before + 3
    }

    @Test
    fun `a payload without the ids it needs, or with ids that are not ids, is dropped`() {
        val before = jdbc.sql("select count(*) from notification_delivery").query(Long::class.java).single()
        feed(AccountEventKind.VERIFIED, mapOf("eventId" to UUID.randomUUID().toString()))
        feed(AccountEventKind.DOCUMENT_READ, mapOf("documentId" to "not-an-id", "ownerId" to "someone"))
        feed(AccountEventKind.GRANT_CREATED, mapOf("grantId" to UUID.randomUUID().toString()))
        listener.onEvent(AccountEventKind.VERIFIED, Event("user.verified", "not json".toByteArray(), null, 1))
        jdbc.sql("select count(*) from notification_delivery").query(Long::class.java).single() shouldBe before
    }

    @Test
    fun `a newer schema version and unknown fields are read as before`() {
        val user = person()
        feed(
            AccountEventKind.VERIFIED,
            mapOf("schemaVersion" to 9, "eventId" to UUID.randomUUID().toString(), "userId" to user.toString(), "newField" to "x"),
        )
        records(user) shouldBe setOf("account.verified/in_app/sent")
    }

    @Test
    fun `a firm command cannot use an account key and an account event cannot use a firm key`() {
        val before = metrics.refusedCount(NoticeRefusal.WRONG_AUDIENCE)
        val recipient = person()
        val firmCommand =
            mapOf(
                "eventId" to UUID.randomUUID().toString(),
                "firmId" to UUID.randomUUID().toString(),
                "eventKey" to AccountKeys.DOCUMENT_READ,
                "recipientIds" to listOf(recipient.toString()),
                "refs" to mapOf("documentId" to UUID.randomUUID().toString()),
            )
        notifyListener.onEvent(Event("notify.requested", json.writeValueAsBytes(firmCommand), null, 1))
        val nilFirm = firmCommand + mapOf("firmId" to NoticeCommand.NO_FIRM.toString(), "eventKey" to "work.job.assigned")
        notifyListener.onEvent(Event("notify.requested", json.writeValueAsBytes(nilFirm), null, 1))
        records(recipient).shouldBeEmpty()
        metrics.refusedCount(NoticeRefusal.WRONG_AUDIENCE) shouldBe before + 2
    }

    @Test
    fun `no rendered text, record or log line holds personal or tax data`() {
        val cat: Catalogue = catalogue.catalogue()
        val renderer = NoticeRenderer()
        val keys = cat.entries.values.filter { it.audience == Audience.ACCOUNT }
        keys.map { it.key }.toSet() shouldBe
            setOf(
                "account.verified",
                "document.read",
                "case.approval_requested",
                "delegation.granted",
                "delegation.granted_delegate",
                "delegation.revoked",
                "delegation.revoked_delegate",
                // AF61: filing-service tells the person that a return was filed
                "case.tax_to_pay",
                "case.refund_due",
            )
        val refs = mapOf("documentId" to UUID.randomUUID().toString(), "grantId" to UUID.randomUUID().toString())
        keys.flatMap { entry -> TemplateLocale.entries.map { renderer.render(cat, entry, it, refs) } }.forEach { notice ->
            val text = "${notice.title} ${notice.body} ${notice.button}"
            TaxDataWords.PATTERN.containsMatchIn(text) shouldBe false
            text shouldNotContain "@"
            Regex("[0-9{}]").containsMatchIn(text) shouldBe false
        }
        val owner = person()
        val logs = LogCapture()
        logs.use {
            extracted(owner)
            granted(person(), person())
            verified(owner)
            approval(owner)
            val text = it.text()
            text shouldNotContain addressOf(owner)
            text shouldNotContain "Secret Employer"
            text shouldNotContain "employer"
        }
        val columns =
            jdbc
                .sql("select * from notification_delivery where account_id = ?")
                .param(owner)
                .query { rs, _ -> (1..rs.metaData.columnCount).joinToString(" ") { rs.getObject(it)?.toString() ?: "" } }
                .list()
                .joinToString(" ")
        columns shouldNotContain "Secret"
        columns shouldNotContain "@"
    }

    @Test
    fun `the mapper reads ids only and derives one stable id for a document without an event id`() {
        val mapper = AccountEventMapper()
        val owner = UUID.randomUUID()
        val document = UUID.randomUUID()
        val node = json.readTree("""{"documentId":"$document","ownerId":"$owner"}""")
        val first = mapper.notices(AccountEventKind.DOCUMENT_READ, node).single()
        mapper.notices(AccountEventKind.DOCUMENT_READ, node).single().eventId shouldBe first.eventId
        first.accountId shouldBe owner
        first.refs shouldBe mapOf("documentId" to document.toString())
    }

    @Test
    fun `a document from an import (one row of a broker CSV) gets no read notice, a scanned one does`() {
        val mapper = AccountEventMapper()
        val ids = """"documentId":"${UUID.randomUUID()}","ownerId":"${UUID.randomUUID()}""""
        mapper.notices(AccountEventKind.DOCUMENT_READ, json.readTree("""{$ids,"source":"import"}""")) shouldBe emptyList()
        mapper.notices(AccountEventKind.DOCUMENT_READ, json.readTree("""{$ids,"source":"scan"}""")).size shouldBe 1
    }
}
