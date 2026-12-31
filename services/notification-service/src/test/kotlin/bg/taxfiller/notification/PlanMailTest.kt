package bg.taxfiller.notification

import bg.taxfiller.messaging.Event
import bg.taxfiller.notification.client.ContactPoints
import bg.taxfiller.notification.client.RecipientDirectory
import bg.taxfiller.notification.client.RecipientDirectoryUnavailableException
import bg.taxfiller.notification.entity.PreferenceEntity
import bg.taxfiller.notification.event.PlanMailListener
import bg.taxfiller.notification.model.PlanMailKind
import bg.taxfiller.notification.model.RenderedEmail
import bg.taxfiller.notification.model.TemplateLocale
import bg.taxfiller.notification.repository.MessageLogRepository
import bg.taxfiller.notification.repository.PreferenceRepository
import bg.taxfiller.notification.service.TemplateLinter
import com.fasterxml.jackson.databind.ObjectMapper
import io.kotest.assertions.throwables.shouldThrow
import io.kotest.matchers.collections.shouldBeEmpty
import io.kotest.matchers.collections.shouldContainExactlyInAnyOrder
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
import org.springframework.test.context.DynamicPropertyRegistry
import org.springframework.test.context.DynamicPropertySource
import java.time.Instant
import java.util.UUID

/**
 * V14: the confirmations on a durable medium for a paid plan, from billing-service's `billing.plan.purchased.v1` and
 * `billing.plan.withdrawn.v1`: one mail per purchase however often the event comes, in the account's language, the
 * address from the directory at send time and never in a log, and no flag or preference that can hold them back.
 */
@SpringBootTest(properties = ["taxfiller.notification.nats.enabled=false"])
@Import(TestBeans::class, NoticeTestBeans::class)
class PlanMailTest {
    companion object {
        /** What billing-service adds to the event so that the receipt can repeat the statement; the name is made up. */
        private val STATEMENT = mapOf("consumerName" to "Проба Примерна", "concludedAt" to "2027-01-10T22:30:00Z")

        @JvmStatic
        @DynamicPropertySource
        fun database(registry: DynamicPropertyRegistry) {
            registry.add("spring.datasource.url") { TestDatabase.url }
            registry.add("spring.flyway.default-schema") { TestDatabase.schema }
        }
    }

    @Autowired lateinit var listener: PlanMailListener

    @Autowired lateinit var directory: FakeDirectory

    @Autowired lateinit var email: CapturingEmailSender

    @Autowired lateinit var flags: FakeFlags

    @Autowired lateinit var messageLog: MessageLogRepository

    @Autowired lateinit var preferences: PreferenceRepository

    @Autowired lateinit var json: ObjectMapper

    @BeforeEach
    fun reset() {
        flags.on = false
        flags.off.clear()
        directory.real = null
    }

    @AfterEach
    fun restore() {
        flags.on = true
        directory.real = null
    }

    /** An account with a made-up `.test` address. */
    private fun account(): UUID {
        val id = UUID.randomUUID()
        directory.points[id] = ContactPoints("holder-${id.toString().take(8)}@example.test", null)
        return id
    }

    private fun addressOf(account: UUID): String = directory.points.getValue(account).email!!

    private fun purchased(
        account: UUID,
        purchase: UUID = UUID.randomUUID(),
        earlyStart: Boolean = false,
        extra: Map<String, Any?> = mapOf("schemaVersion" to 1),
    ): ByteArray {
        val common =
            mapOf(
                "eventId" to UUID.randomUUID().toString(),
                "occurredAt" to "2027-01-10T22:30:05Z",
                "accountId" to account.toString(),
                "actorId" to account.toString(),
                "purchaseId" to purchase.toString(),
                "planKey" to "plus",
                // 00:30 on 11.01.2027 in Sofia; the withdrawal ends at midnight after 24.01.2027
                "concludedAt" to "2027-01-10T22:30:00Z",
                "withdrawalEndsAt" to "2027-01-24T22:00:00Z",
                "serviceStartsAt" to "2027-01-10T22:30:00Z",
                "earlyStart" to earlyStart,
            )
        val early =
            if (earlyStart) {
                mapOf(
                    "earlyStartRequestVersion" to "2027-01",
                    "earlyStartRequestedAt" to "2027-01-10T22:29:00Z",
                    "acknowledgementVersion" to "2027-02",
                    "acknowledgedAt" to "2027-01-10T22:29:30Z",
                )
            } else {
                emptyMap()
            }
        return json.writeValueAsBytes(common + early + extra)
    }

    private fun withdrawn(
        account: UUID,
        purchase: UUID = UUID.randomUUID(),
        refundDue: Boolean = true,
        statement: Map<String, String> = STATEMENT,
    ): ByteArray =
        json.writeValueAsBytes(
            statement +
                mapOf(
                    "schemaVersion" to 1,
                    "eventId" to UUID.randomUUID().toString(),
                    "occurredAt" to "2027-01-15T10:00:05Z",
                    "accountId" to account.toString(),
                    "actorId" to account.toString(),
                    "purchaseId" to purchase.toString(),
                    "planKey" to "plus",
                    "statementVersion" to "2027-03",
                    "receivedAt" to "2027-01-15T10:00:00Z",
                    "refundDue" to refundDue,
                ),
        )

    private fun deliver(
        kind: PlanMailKind,
        data: ByteArray,
        deliveries: Long = 1,
    ) = listener.onEvent(kind, Event(kind.subject, data, UUID.randomUUID().toString(), deliveries))

    @Test
    fun `the plan events are consumed, each on its own durable`() {
        PlanMailKind.entries.map { it.subject } shouldContainExactlyInAnyOrder
            listOf("billing.plan.purchased.v1", "billing.plan.withdrawn.v1", "billing.plan.ended.v1")
        PlanMailKind.entries.map { it.durable } shouldContainExactlyInAnyOrder
            listOf("notification-billing-plan-purchased-v1", "notification-billing-plan-withdrawn-v1", "notification-billing-plan-ended-v1")
    }

    /** What billing-service says of the plan sold since V42. */
    private val sold =
        mapOf(
            "planType" to "one_return",
            "taxYear" to 2026,
            "country" to "BG",
            "texts" to
                mapOf(
                    "bg" to described("Примерен план", "Примерна услуга", "Крайна цена с включени ДДС и всички такси.", "Не се подновява."),
                    "en" to described("Example plan", "Example service", "Final price, including VAT and all fees.", "Does not renew."),
                ),
            "trader" to
                mapOf(
                    "name" to "Example Trader Ltd",
                    "address" to "1 Example Street",
                    "registrationNumber" to "000000000",
                    "email" to "plans@example.test",
                    "phone" to "+359 2 000 0000",
                ),
        )

    private fun described(
        name: String,
        includes: String,
        vat: String,
        term: String,
    ) = mapOf("name" to name, "includes" to listOf(includes, "$includes 2"), "vatStatement" to vat, "termStatement" to term)

    @Test
    fun `the confirmation says what was sold and by whom and names the stored confirmation, in the reader's language (V42)`() {
        val account = account()
        val purchase = UUID.randomUUID()
        deliver(PlanMailKind.PURCHASED, purchased(account, purchase, extra = sold))
        val text = email.to(addressOf(account)).single().text
        listOf(
            "план „Примерен план“. Включва: Примерна услуга; Примерна услуга 2. Не се подновява.",
            "Крайна цена с включени ДДС",
            "Example Trader Ltd, адрес: 1 Example Street",
            "+359 2 000 0000",
            "Стандартен формуляр за отказ",
            "една декларация: 2026, BG",
            "http://localhost:8082/account?confirmation=$purchase",
        ).forEach { text shouldContain it }

        val english = account()
        preferences.save(PreferenceEntity(english, "en", null, null), Instant.parse("2027-01-10T22:00:00Z"))
        deliver(PlanMailKind.PURCHASED, purchased(english, extra = sold))
        email.to(addressOf(english)).single().text shouldContain "the plan “Example plan”. It includes: Example service; Example service 2."
    }

    @Test
    fun `an ended contract sends one confirmation, with the refund day only when a refund is due (V42)`() {
        val account = account()
        val purchase = UUID.randomUUID()
        val refunded = ended(account, purchase, refundDue = true)
        deliver(PlanMailKind.ENDED, refunded)
        deliver(PlanMailKind.ENDED, refunded, deliveries = 2)
        val mail = email.to(addressOf(account)).single()
        mail.subject shouldBe "Договорът ти за платен план е прекратен"
        mail.text shouldContain "на 15.03.2027 в 14:30 ч. българско време"
        mail.text shouldContain "сключен на 11.01.2027"
        mail.text shouldContain "най-късно до 29.03.2027"
        messageLog.find("plan_contract_ended-$purchase")!!.reason shouldBe "billing.plan.ended.v1"
        val nothing = account()
        deliver(PlanMailKind.ENDED, ended(nothing, refundDue = false))
        email.to(addressOf(nothing)).single().text shouldNotContain "най-късно"
    }

    private fun ended(
        account: UUID,
        purchase: UUID = UUID.randomUUID(),
        refundDue: Boolean,
    ): ByteArray =
        json.writeValueAsBytes(
            mapOf(
                "eventId" to UUID.randomUUID().toString(),
                "occurredAt" to "2027-03-15T12:30:05Z",
                "accountId" to account.toString(),
                "purchaseId" to purchase.toString(),
                "planKey" to "plus",
                "concludedAt" to "2027-01-10T22:30:00Z",
                "endedAt" to "2027-03-15T12:30:00Z",
                "refundDue" to refundDue,
            ),
        )

    @Test
    fun `a purchase sends one confirmation however often the event comes, with the dates as the person sees them`() {
        val account = account()
        val purchase = UUID.randomUUID()
        deliver(PlanMailKind.PURCHASED, purchased(account, purchase))
        deliver(PlanMailKind.PURCHASED, purchased(account, purchase), deliveries = 2)

        val mail = email.to(addressOf(account)).single()
        mail.subject shouldBe "Потвърждение на договора за платения ти план"
        mail.text shouldContain "11.01.2027"
        mail.text shouldContain "до 24.01.2027 включително"
        mail.text shouldContain "http://localhost:8082/account"
        mail.text shouldContain "http://localhost:8082/legal/terms"
        mail.text shouldNotContain "версия"
        val row = messageLog.find("plan_purchase_confirmed-$purchase")!!
        row.status shouldBe "sent"
        row.template shouldBe "plan_purchase_confirmed"
        row.recipientUserId shouldBe account
        row.reason shouldBe "billing.plan.purchased.v1"
    }

    @Test
    fun `an early start names the express request and the acknowledgement with their versions and days`() {
        val account = account()
        preferences.save(PreferenceEntity(account, "en", null, null), Instant.parse("2027-01-10T22:00:00Z"))
        deliver(PlanMailKind.PURCHASED, purchased(account, earlyStart = true))

        val mail = email.to(addressOf(account)).single()
        mail.subject shouldBe "Confirmation of your paid plan contract"
        mail.text shouldContain "version 2027-01, received on 11.01.2027"
        mail.text shouldContain "version 2027-02, received on 11.01.2027"
    }

    @Test
    fun `a withdrawal sends one receipt, with the refund day only when a refund is due`() {
        val withRefund = account()
        val purchase = UUID.randomUUID()
        deliver(PlanMailKind.WITHDRAWN, withdrawn(withRefund, purchase))
        deliver(PlanMailKind.WITHDRAWN, withdrawn(withRefund, purchase), deliveries = 2)
        val mail = email.to(addressOf(withRefund)).single()
        mail.subject shouldBe "Получихме отказа ти от договора"
        mail.text shouldContain "15.01.2027"
        mail.text shouldContain "версия 2027-03"
        mail.text shouldContain "най-късно до 29.01.2027"
        messageLog.find("plan_withdrawal_received-$purchase")!!.status shouldBe "sent"

        val noRefund = account()
        deliver(PlanMailKind.WITHDRAWN, withdrawn(noRefund, refundDue = false))
        email.to(addressOf(noRefund)).single().text shouldNotContain "най-късно"
    }

    @Test
    fun `the receipt repeats the statement and gives the day and the hour in Sofia`() {
        val account = account()
        deliver(PlanMailKind.WITHDRAWN, withdrawn(account))
        val mail = email.to(addressOf(account)).single()
        val said =
            "Аз, Проба Примерна, уведомявам, че се отказвам от договора си за платения план „plus“, сключен на 11.01.2027. " +
                "Искам потвърждението да бъде изпратено на ${addressOf(account)}."
        mail.text shouldContain said
        mail.html shouldContain said
        mail.text shouldContain "на 15.01.2027 в 12:00 ч. българско време"

        val english = account()
        preferences.save(PreferenceEntity(english, "en", null, null), Instant.parse("2027-01-10T22:00:00Z"))
        deliver(PlanMailKind.WITHDRAWN, withdrawn(english))
        val text = email.to(addressOf(english)).single().text
        text shouldContain "I, Проба Примерна, give notice that I withdraw from my contract for the paid plan “plus”, " +
            "made on 11.01.2027. Send the confirmation to ${addressOf(english)}."
        text shouldContain "on 15.01.2027 at 12:00 Bulgarian time"
    }

    @Test
    fun `an event of the text without the name still sends the receipt, without half a statement`() {
        val account = account()
        deliver(PlanMailKind.WITHDRAWN, withdrawn(account, statement = emptyMap()))
        val mail = email.to(addressOf(account)).single()
        mail.text shouldContain "15.01.2027 в 12:00 ч."
        mail.text shouldNotContain "Аз,"
        mail.text shouldNotContain "Съдържание на изявлението"
    }

    @Test
    fun `every flag off still sends, because the confirmation is a legally required service message`() {
        val account = account()
        deliver(PlanMailKind.PURCHASED, purchased(account))
        email.to(addressOf(account)) shouldHaveSize 1
    }

    @Test
    fun `an account without an address gets nothing and identity away throws for a redelivery`() {
        val stranger = UUID.randomUUID()
        val before = email.sent.size
        deliver(PlanMailKind.PURCHASED, purchased(stranger))
        email.sent.size shouldBe before

        val account = account()
        val data = purchased(account)
        directory.real = RecipientDirectory { throw RecipientDirectoryUnavailableException("identity_unreachable", silent = true) }
        shouldThrow<RecipientDirectoryUnavailableException> { deliver(PlanMailKind.PURCHASED, data) }
        email.to(addressOf(account)).shouldBeEmpty()

        directory.real = null
        deliver(PlanMailKind.PURCHASED, data, deliveries = 2)
        email.to(addressOf(account)) shouldHaveSize 1
    }

    @Test
    fun `a newer schema version with unknown fields is read, a malformed or incomplete event is dropped`() {
        val account = account()
        deliver(PlanMailKind.PURCHASED, purchased(account, extra = mapOf("schemaVersion" to 2, "futureField" to "ignored")))
        email.to(addressOf(account)) shouldHaveSize 1

        deliver(PlanMailKind.PURCHASED, """{"eventId":"not-an-id"}""".toByteArray())
        deliver(PlanMailKind.WITHDRAWN, "not json".toByteArray())
        // an early start without its acknowledgement is not a confirmation we can make
        deliver(PlanMailKind.PURCHASED, purchased(account, earlyStart = true, extra = mapOf("acknowledgedAt" to " ")))
        email.to(addressOf(account)) shouldHaveSize 1
    }

    @Test
    fun `no address or name appears in the logs`() {
        val account = account()
        LogCapture().use { captured ->
            deliver(PlanMailKind.PURCHASED, purchased(account))
            deliver(PlanMailKind.WITHDRAWN, withdrawn(account))
            captured.text() shouldNotContain addressOf(account)
            captured.text() shouldNotContain "Примерна"
        }
        email.to(addressOf(account)) shouldHaveSize 2
    }
}

/**
 * The two templates: transactional (no unsubscribe), both languages, no amount. The contract's confirmation takes dates,
 * versions and links only; the receipt also repeats the withdrawal statement (ЗЗП чл. 52а, ал. 5).
 */
class PlanMailTemplatesTest {
    private val linter = TemplateLinter(RealTemplates.repository.layout(), RealTemplates.renderer)

    private fun render(
        name: String,
        locale: TemplateLocale,
        params: Map<String, String>,
    ) = RealTemplates.repository
        .find(
            name,
        )!!
        .let { RealTemplates.renderer.render(it, locale, RealTemplates.validator.validate(it, params)) }

    private fun assertClean(
        out: RenderedEmail,
        params: Map<String, String>,
    ) {
        listOf(out.subject, out.html, out.text).forEach { text ->
            listOf("{{", "}}", "€", "лв", "BGN", "EUR").forEach { text shouldNotContain it }
            // the one address allowed is the reader's own, inside the statement the receipt repeats
            // ... and, in a confirmation, the seller's (V42)
            listOfNotNull(params["email"], params["trader_email"]).fold(text) { left, own -> left.replace(own, "") } shouldNotContain "@"
        }
        out.html shouldContain "href=\"${params.getValue("link")}\""
        if (params.containsKey("request_version")) out.text shouldContain "2027-02" else out.text shouldNotContain "2027-02"
    }

    private val purchase =
        mapOf(
            "date" to "2027-01-11",
            "start_date" to "2027-01-11",
            "withdrawal_date" to "2027-01-24",
            "link" to "https://app.taxfiller.localhost/account",
            "terms_link" to "https://app.taxfiller.localhost/legal/terms",
        )
    private val early =
        mapOf("request_version" to "2027-01", "request_date" to "2027-01-10", "ack_version" to "2027-02", "ack_date" to "2027-01-10")
    private val withdrawal =
        mapOf(
            "date" to "2027-01-15",
            "time" to "23:50",
            "statement_version" to "2027-03",
            "link" to "https://app.taxfiller.localhost/account",
        )
    private val sold =
        mapOf(
            "plan" to "Example plan",
            "includes" to "Example service; Another one",
            "vat_statement" to "Final price, including VAT and all fees.",
            "term_statement" to "Does not renew.",
            "trader_name" to "Example Trader Ltd",
            "trader_address" to "1 Example Street",
            "trader_number" to "000000000",
            "trader_email" to "plans@example.test",
            "trader_phone" to "+359 2 000 0000",
            "confirmation_link" to "https://app.taxfiller.localhost/account?confirmation=00000000-0000-4000-8000-000000000001",
        )
    private val ending =
        mapOf(
            "date" to "2027-03-15",
            "time" to "14:30",
            "contract_date" to "2027-01-11",
            "link" to "https://app.taxfiller.localhost/account",
        )
    private val statement =
        mapOf(
            "consumer_name" to "Проба Примерна",
            "plan" to "plus",
            "contract_date" to "2027-01-11",
            "email" to "person@example.test",
        )

    @Test
    fun `all are transactional, pass the lint and take exactly the params the law needs, no amount`() {
        listOf("plan_purchase_confirmed", "plan_withdrawal_received", "plan_contract_ended").forEach { name ->
            val template = RealTemplates.repository.find(name)!!
            template.category.optional shouldBe false
            linter.lint(template) shouldBe emptyList()
        }
        RealTemplates.repository
            .find("plan_purchase_confirmed")!!
            .params.keys shouldBe
            setOf(
                "date",
                "start_date",
                "withdrawal_date",
                "link",
                "terms_link",
                "request_version",
                "request_date",
                "ack_version",
                "ack_date",
            ) + sold.keys + "covered_return"
        RealTemplates.repository
            .find("plan_contract_ended")!!
            .params.keys shouldBe ending.keys + "refund_date"
        RealTemplates.repository
            .find("plan_withdrawal_received")!!
            .params.keys shouldBe
            setOf("date", "time", "statement_version", "link", "refund_date", "consumer_name", "plan", "contract_date", "email")
    }

    @Test
    fun `each renders in both languages with and without its optional part, clean of placeholders and amounts`() {
        val cases =
            listOf(
                "plan_purchase_confirmed" to purchase,
                "plan_purchase_confirmed" to purchase + early,
                "plan_purchase_confirmed" to purchase + early + sold,
                "plan_purchase_confirmed" to purchase + sold + ("covered_return" to "2026, BG"),
                "plan_contract_ended" to ending,
                "plan_contract_ended" to ending + ("refund_date" to "2027-03-29"),
                "plan_withdrawal_received" to withdrawal,
                "plan_withdrawal_received" to withdrawal + ("refund_date" to "2027-01-29"),
                "plan_withdrawal_received" to withdrawal + statement,
                "plan_withdrawal_received" to withdrawal + statement + ("refund_date" to "2027-01-29"),
            )
        cases.forEach { (name, params) -> TemplateLocale.entries.forEach { locale -> assertClean(render(name, locale, params), params) } }
        render("plan_purchase_confirmed", TemplateLocale.BG, purchase + early).text shouldNotContain "!"
        render("plan_purchase_confirmed", TemplateLocale.EN, purchase).text shouldContain
            "withdrawal function in your account, or with the model withdrawal form"
    }
}
