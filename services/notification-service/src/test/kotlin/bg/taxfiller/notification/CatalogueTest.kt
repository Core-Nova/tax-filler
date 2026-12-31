package bg.taxfiller.notification

import bg.taxfiller.notification.mapper.CatalogueYamlMapper
import bg.taxfiller.notification.mapper.NotificationDtoMapper
import bg.taxfiller.notification.model.Audience
import bg.taxfiller.notification.model.Channel
import bg.taxfiller.notification.model.Delivery
import bg.taxfiller.notification.model.DeliveryStatus
import bg.taxfiller.notification.model.QuietHours
import bg.taxfiller.notification.model.TemplateLocale
import bg.taxfiller.notification.model.UpdateAudience
import bg.taxfiller.notification.repository.ClasspathCatalogueRepository
import bg.taxfiller.notification.service.CatalogueLinter
import bg.taxfiller.notification.service.NoticeRenderer
import io.kotest.matchers.collections.shouldBeEmpty
import io.kotest.matchers.shouldBe
import io.kotest.matchers.shouldNotBe
import io.kotest.matchers.string.shouldContain
import io.kotest.matchers.string.shouldNotContain
import io.kotest.matchers.string.shouldStartWith
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.assertThrows
import org.springframework.core.io.DefaultResourceLoader
import java.time.Instant
import java.time.LocalTime
import java.util.UUID

/** The catalogue as shipped: complete, lint-clean, covering every key the services send; and quiet-hour arithmetic. */
class CatalogueTest {
    private val catalogue = ClasspathCatalogueRepository(DefaultResourceLoader(), CatalogueYamlMapper()).catalogue()

    @Test
    fun `the catalogue passes the lint`() {
        CatalogueLinter().lint(catalogue).shouldBeEmpty()
    }

    @Test
    fun `every key the firm services send today is in the catalogue for the right audience`() {
        // work-service RequestItemService.REMINDER_KEY, conversation-service CommentService.MENTION_EVENT and
        // MessageService.CHAT_MESSAGE, billing-service PaymentService.REMINDER_EVENT and OverdueSweepService's two keys;
        // a rule set through the API may name any key below (work-service checks only the shape)
        mapOf(
            "work.request.reminder" to Audience.CONTACT,
            "conversation.mention" to Audience.MEMBER,
            "conversation.chat_message" to Audience.CONTACT,
            // AF15: conversation-service LiveChatService.CLIENT_MESSAGE, to the client group's lead
            "conversation.client_message" to Audience.MEMBER,
            "billing.invoice.reminder" to Audience.CONTACT,
            "billing.invoice.overdue" to Audience.CONTACT,
            "billing.invoice.overdue_lead" to Audience.MEMBER,
            "billing.invoice.debit_notice" to Audience.CONTACT,
            "billing.invoice.payment_failed" to Audience.CONTACT,
            // AF33: practice-service AuthoritySweepService (key = practice.<poa|kep>.expiring_<30|7|expired>)
            "practice.poa.expiring_30" to Audience.MEMBER,
            "practice.poa.expiring_7" to Audience.MEMBER,
            "practice.poa.expiring_expired" to Audience.MEMBER,
            "practice.kep.expiring_30" to Audience.MEMBER,
            "practice.kep.expiring_7" to Audience.MEMBER,
            "practice.kep.expiring_expired" to Audience.MEMBER,
            // TX30: work-service DeadlineReminders
            "work.deadline.due_soon" to Audience.MEMBER,
            "work.deadline.overdue" to Audience.MEMBER,
            // AX07: work-service AutomationRules.noticeKey, by the recipients of the rule
            "work.automation" to Audience.MEMBER,
            "work.automation_contact" to Audience.CONTACT,
            // AX11: work-service WorkNotices (key = work.<event>)
            "work.job.assigned" to Audience.MEMBER,
            "work.job.status_changed" to Audience.MEMBER,
            "work.request.sent" to Audience.CONTACT,
            "work.request.completed" to Audience.MEMBER,
            "work.approval.requested" to Audience.CONTACT,
            "work.approval.answered" to Audience.MEMBER,
            "work.timesheet.approved" to Audience.MEMBER,
            "work.proposal.signed" to Audience.MEMBER,
        ).forEach { (key, audience) -> catalogue.find(key)?.audience shouldBe audience }
    }

    @Test
    fun `a member key names the Updates tab it is listed under and no other key does`() {
        catalogue.entries.values
            .filter { it.audience == Audience.MEMBER }
            .filter { it.updateAudience == null }
            .map { it.key }
            .shouldBeEmpty()
        catalogue.entries.values
            .filter { it.audience != Audience.MEMBER && it.updateAudience != null }
            .map { it.key }
            .shouldBeEmpty()
        catalogue.find("conversation.mention")?.updateAudience shouldBe UpdateAudience.TEAM
        catalogue.find("conversation.client_message")?.updateAudience shouldBe UpdateAudience.CLIENTS
        catalogue.find("practice.poa.expiring_7")?.updateAudience shouldBe UpdateAudience.CLIENTS
        catalogue.find("document.read")?.updateAudience shouldBe null
    }

    @Test
    fun `an inbox item names its tab, and all for a notice that is listed under All only`() {
        inboxAudience("work.job.assigned") shouldBe "team"
        inboxAudience("conversation.client_message") shouldBe "clients"
        inboxAudience("document.read") shouldBe "all"
    }

    private fun inboxAudience(key: String): String {
        val notice = NoticeRenderer().render(catalogue, catalogue.find(key)!!, TemplateLocale.EN, emptyMap())
        val delivery =
            Delivery(
                id = UUID.randomUUID(),
                eventId = UUID.randomUUID(),
                firmId = UUID.randomUUID(),
                accountId = UUID.randomUUID(),
                eventKey = key,
                channel = Channel.IN_APP,
                status = DeliveryStatus.SENT,
                attempts = 1,
                refs = emptyMap(),
                dueAt = Instant.EPOCH,
                readAt = null,
                createdAt = Instant.EPOCH,
            )
        return NotificationDtoMapper().toDto(delivery, notice).audience
    }

    @Test
    fun `an unknown updates value stops startup`() {
        val text = "{title: t, body: b}"
        val bad =
            "home: {member: /a, contact: /b, account: /c}\nbutton: {bg: x, en: x}\nnotices:\n" +
                "  a.b:\n    audience: member\n    updates: staff\n    label: {bg: x, en: x}\n" +
                "    channels: {in_app: true}\n    link: /a\n    bg: $text\n    en: $text\n"
        assertThrows<IllegalStateException> { CatalogueYamlMapper().catalogue(bad) }.message shouldContain "updates must be team or clients"
    }

    @Test
    fun `urgent notices, security notices and mentions are marked, and nothing else is`() {
        catalogue.entries.values
            .filter { it.isUrgent }
            .map { it.key }
            .toSet() shouldBe
            setOf(
                "billing.invoice.overdue",
                "compliance.aml.rereview_due",
                // O05: access granted or ended is told to both sides and is not held for a digest
                "delegation.granted",
                "delegation.granted_delegate",
                "delegation.revoked",
                "delegation.revoked_delegate",
                // V44: the confirmation of a consumer's contract and the receipt of a withdrawal are locked, so nobody loses them
                "practice.proposal.contract_confirmed",
                "practice.proposal.withdrawal_received",
                // V48: every partner hears of a deletion in time to stop it
                "firm.deletion_requested",
                "firm.deletion_confirmed",
                "firm.deletion_cancelled",
            )
        catalogue.entries.values
            .filter { it.locked }
            .map { it.key }
            .toSet() shouldBe
            setOf("practice.proposal.contract_confirmed", "practice.proposal.withdrawal_received") +
            DeletionNoticeCatalogueTest.DELETION_KEYS
        // `always` goes past the firm's flag: only the deletion of data does, and only locked keys may
        catalogue.entries.values
            .filter { it.always }
            .map { it.key }
            .toSet() shouldBe DeletionNoticeCatalogueTest.DELETION_KEYS
        catalogue.entries.values
            .filter { it.mention }
            .map { it.key } shouldBe listOf("conversation.mention")
        catalogue.find("conversation.mention")!!.isUrgent shouldBe false
        catalogue.find("conversation.mention")!!.breaksMute shouldBe true
        catalogue.find("work.job.assigned")!!.breaksMute shouldBe false
    }

    @Test
    fun `the links of the sent keys use the refs their senders put in`() {
        catalogue.find("work.request.reminder")!!.linkRefs() shouldBe listOf("requestId")
        catalogue.find("conversation.mention")!!.linkRefs() shouldBe listOf("record")
        catalogue.find("conversation.chat_message")!!.linkRefs() shouldBe listOf("threadId")
        catalogue.find("conversation.client_message")!!.linkRefs() shouldBe listOf("clientId")
        catalogue.find("compliance.aml.rereview_due")!!.linkRefs() shouldBe listOf("amlFileId")
        catalogue.find("billing.invoice.reminder")!!.linkRefs() shouldBe listOf("invoiceId")
        catalogue.find("practice.poa.expiring_7")!!.linkRefs() shouldBe listOf("clientId")
        catalogue.find("billing.invoice.overdue")!!.linkRefs() shouldBe listOf("invoiceId")
        catalogue.find("billing.invoice.overdue_lead")!!.linkRefs() shouldBe listOf("invoiceId")
        catalogue.find("billing.invoice.debit_notice")!!.linkRefs() shouldBe listOf("invoiceId")
        catalogue.find("billing.invoice.payment_failed")!!.linkRefs() shouldBe listOf("invoiceId")
    }

    @Test
    fun `the fee letter notice is for portal contacts, links to the proposal and has no placeholders in either language`() {
        val entry = catalogue.find("practice.proposal.fee_letter")!!
        entry.audience shouldBe Audience.CONTACT
        entry.isUrgent shouldBe false
        entry.linkRefs() shouldBe listOf("proposalId")
        val renderer = NoticeRenderer()
        val refs = mapOf("proposalId" to "p1", "clientId" to "c1", "letterId" to "l1")
        TemplateLocale.entries.forEach { locale ->
            val text = renderer.render(catalogue, entry, locale, refs)
            text.path shouldBe "/portal/proposals/p1"
            listOf(text.title, text.body).forEach { it shouldNotContain "{" }
            listOf(text.title, text.body).forEach { it shouldNotContain "€" }
            listOf(text.title, text.body).forEach { it.any(Char::isDigit) shouldBe false }
        }
        renderer.render(catalogue, entry, TemplateLocale.BG, refs).body shouldContain "писмо"
        renderer.render(catalogue, entry, TemplateLocale.EN, refs).title shouldContain "letter"
    }

    @Test
    fun `SMS and Viber are offered to portal contacts and people's own accounts only, never to firm members, and are off by default`() {
        catalogue.entries.values.forEach { entry ->
            listOf(Channel.SMS, Channel.VIBER).forEach { channel ->
                if (entry.allows(channel)) {
                    (entry.audience in listOf(Audience.CONTACT, Audience.ACCOUNT)) shouldBe true
                    entry.defaults[channel] shouldBe false
                }
            }
        }
    }

    @Test
    fun `the nine keys of the individual journey have the audience and the default channels of the design (AF61)`() {
        mapOf(
            "practice.lead.self_signup" to Pair(Audience.MEMBER, mapOf("in_app" to true, "push" to true, "email" to false)),
            "practice.proposal.to_sign" to Pair(Audience.CONTACT, mapOf("in_app" to true, "push" to true, "email" to true)),
            "work.request.item_rejected" to Pair(Audience.CONTACT, mapOf("in_app" to true, "push" to true, "email" to true)),
            "work.request.missing" to Pair(Audience.CONTACT, mapOf("in_app" to true, "push" to false, "email" to true)),
            "work.request.item_available" to Pair(Audience.CONTACT, mapOf("in_app" to true, "push" to true, "email" to true)),
            "work.return.filed" to Pair(Audience.CONTACT, mapOf("in_app" to true, "push" to true, "email" to true, "viber" to false)),
            "billing.invoice.issued" to Pair(Audience.CONTACT, mapOf("in_app" to true, "push" to false, "email" to true)),
            "case.tax_to_pay" to Pair(Audience.ACCOUNT, mapOf("in_app" to true, "push" to true, "email" to true, "viber" to false)),
            "case.refund_due" to Pair(Audience.ACCOUNT, mapOf("in_app" to true, "push" to true, "email" to true)),
        ).forEach { (key, expected) ->
            val entry = catalogue.find(key)!!
            entry.audience shouldBe expected.first
            entry.defaults.mapKeys { it.key.code } shouldBe expected.second
            entry.locked shouldBe false
            entry.restricted shouldBe false
            entry.allows(Channel.SMS) shouldBe false
            // the texts differ per language, have no placeholder and no digit (no amount, no rate, no date)
            entry.texts.getValue(TemplateLocale.BG) shouldNotBe entry.texts.getValue(TemplateLocale.EN)
            entry.texts.values
                .flatMap { listOf(it.title, it.body) }
                .forEach { text -> text.any(Char::isDigit) shouldBe false }
        }
        catalogue.find("practice.lead.self_signup")!!.updateAudience shouldBe UpdateAudience.CLIENTS
        catalogue.find("practice.lead.self_signup")!!.linkRefs() shouldBe listOf("clientId")
        catalogue.find("work.request.missing")!!.linkRefs() shouldBe listOf("requestId")
        catalogue.find("billing.invoice.issued")!!.linkRefs() shouldBe listOf("invoiceId")
        catalogue.find("case.tax_to_pay")!!.linkRefs() shouldBe emptyList()
    }

    @Test
    fun `every key the journey's senders use renders in both languages with no name, amount or placeholder (AF61)`() {
        // practice-service, work-service and filing-service senders, and the approval request of the return
        val keys =
            listOf(
                "practice.lead.self_signup",
                "practice.proposal.to_sign",
                "work.request.item_rejected",
                "work.request.missing",
                "work.request.item_available",
                "work.return.filed",
                "case.tax_to_pay",
                "case.refund_due",
                "case.approval_requested",
            )
        val renderer = NoticeRenderer()
        keys.forEach { key ->
            val entry = catalogue.find(key)!!
            TemplateLocale.entries.forEach { locale ->
                val out = renderer.render(catalogue, entry, locale, emptyMap())
                listOf(out.title, out.body).forEach { text ->
                    text.isNotBlank() shouldBe true
                    text shouldNotContain "{"
                    text shouldNotContain "@"
                }
            }
        }
        catalogue.find("practice.not_a_key") shouldBe null
        catalogue.find("case.tax_to_pay")!!.audience shouldBe Audience.ACCOUNT
        catalogue.find("case.approval_requested")!!.audience shouldBe Audience.ACCOUNT
    }

    @Test
    fun `a notice to sign goes to the power of attorney, else the proposal, else the portal home (AF59)`() {
        val renderer = NoticeRenderer()
        val entry = catalogue.find("practice.proposal.to_sign")!!
        val paths =
            listOf(
                mapOf("poaId" to "p1", "proposalId" to "q1", "clientId" to "c1"),
                mapOf("proposalId" to "q1", "clientId" to "c1"),
                mapOf("clientId" to "c1"),
            ).map { renderer.render(catalogue, entry, TemplateLocale.EN, it).path }
        paths shouldBe listOf("/portal/poas/p1", "/portal/proposals/q1", "/portal")
        CatalogueLinter().lint(catalogue).shouldBeEmpty()
    }

    @Test
    fun `a member key is never offered to a portal audience, so a contact or an account never sees the compliance keys`() {
        val portal = catalogue.entries.values.filter { it.audience != Audience.MEMBER }
        portal.none { it.key.startsWith("compliance.") || it.restricted } shouldBe true
        catalogue.find("practice.lead.self_signup")!!.audience shouldBe Audience.MEMBER
    }

    @Test
    fun `every compliance notice is for firm members only, so none can reach a client or a taxpayer (V25)`() {
        val keys = catalogue.entries.values.filter { it.key.startsWith("compliance.") }
        keys.map { it.key } shouldBe
            listOf(
                "compliance.aml.rereview_due",
                // AF33: identity documents in AML files near expiry
                "compliance.aml.id_expiring_30",
                "compliance.aml.id_expiring_7",
                "compliance.aml.id_expiring_expired",
            )
        val renderer = NoticeRenderer()
        keys.forEach { entry ->
            entry.audience shouldBe Audience.MEMBER
            // V27: the audience is enforced at dispatch, not only declared (AudienceGuardTest covers every restricted key)
            entry.restricted shouldBe true
            // no text channel (they are offered to portal contacts only) and a link into the firm workspace, never the portal
            entry.allows(Channel.SMS) shouldBe false
            entry.allows(Channel.VIBER) shouldBe false
            val home = catalogue.home.getValue(Audience.MEMBER)
            TemplateLocale.entries.forEach { locale ->
                renderer.render(catalogue, entry, locale, emptyMap()).path shouldBe home
                renderer.render(catalogue, entry, locale, mapOf("amlFileId" to "f1")).path shouldStartWith "/firm/"
            }
        }
    }

    @Test
    fun `the restricted keys are exactly the compliance keys, and an account key cannot be restricted (V27)`() {
        val restricted = catalogue.entries.values.filter { it.restricted }
        restricted.map { it.key } shouldBe catalogue.entries.keys.filter { it.startsWith("compliance.") }
        val account = catalogue.entries.values.first { it.audience == Audience.ACCOUNT }
        val broken = catalogue.copy(entries = mapOf(account.key to account.copy(restricted = true)))
        CatalogueLinter().lint(broken) shouldBe listOf("${account.key}: an account key cannot be restricted")
    }

    @Test
    fun `a missing ref sends the person to the audience home`() {
        val renderer = NoticeRenderer()
        val entry = catalogue.find("work.request.reminder")!!
        renderer.render(catalogue, entry, TemplateLocale.EN, mapOf("requestId" to "r1")).path shouldBe "/portal/requests/r1"
        renderer.render(catalogue, entry, TemplateLocale.EN, emptyMap()).path shouldBe "/portal"
        renderer.render(catalogue, entry, TemplateLocale.BG, emptyMap()).title shouldContain "Напомняне"
    }

    @Test
    fun `a broken catalogue stops startup`() {
        val bad = "home: {member: /firm, contact: /portal}\nbutton: {bg: a, en: b}\nnotices:\n  x.y:\n    audience: member\n"
        assertThrows<IllegalStateException> { CatalogueYamlMapper().catalogue(bad) }
        val badChannel = bad + "    label: {bg: a, en: b}\n    channels: {fax: true}\n"
        assertThrows<IllegalStateException> { CatalogueYamlMapper().catalogue(badChannel) }
    }

    @Test
    fun `quiet hours across midnight end the next morning in Sofia`() {
        val quiet = QuietHours(LocalTime.of(22, 0), LocalTime.of(7, 0))
        quiet.nextAllowed(Instant.parse("2026-12-09T21:30:00Z")) shouldBe Instant.parse("2026-12-10T05:00:00Z")
        quiet.nextAllowed(Instant.parse("2026-12-10T03:00:00Z")) shouldBe Instant.parse("2026-12-10T05:00:00Z")
        quiet.nextAllowed(Instant.parse("2026-12-09T10:00:00Z")) shouldBe Instant.parse("2026-12-09T10:00:00Z")
    }

    @Test
    fun `quiet hours within a day and in summer time`() {
        val lunch = QuietHours(LocalTime.of(12, 0), LocalTime.of(13, 0))
        // 12:30 in Sofia in July is 09:30 UTC (UTC+3)
        lunch.nextAllowed(Instant.parse("2026-07-01T09:30:00Z")) shouldBe Instant.parse("2026-07-01T10:00:00Z")
        lunch.nextAllowed(Instant.parse("2026-07-01T10:00:00Z")) shouldBe Instant.parse("2026-07-01T10:00:00Z")
    }
}
