package bg.taxfiller.conversation

import bg.taxfiller.conversation.service.MailSendService
import io.kotest.matchers.collections.shouldContain
import io.kotest.matchers.collections.shouldContainExactly
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.AfterEach
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import java.util.UUID
import java.util.concurrent.Callable
import java.util.concurrent.Executors

/**
 * AX08: the committed claim before a firm e-mail is handed to the provider. A failure after the provider accepted the
 * mail never leads to a second hand-over (by `send`, by the sweep or by a retry); a refusal before acceptance can be
 * retried; two sweeps hand a mail over once; `send_check` is a visible state a member settles.
 */
class MailSendClaimTest : ConversationTestBase() {
    @Autowired lateinit var sending: MailSendService

    @AfterEach
    fun serverBack() {
        mailServer.failing = false
        mailServer.failAfterAccept = false
        mailServer.delayMs = 0
    }

    private fun draft(
        who: Member,
        mailbox: Answer,
    ): Answer =
        create(
            "mail",
            who,
            mapOf(
                "clientId" to someone(),
                "mailboxId" to mailbox.id,
                "to" to listOf("tania@example.test"),
                "subject" to "Example-mail-subject",
                "body" to "Example mail body",
            ),
        )

    private fun send(
        mail: Answer,
        who: Member,
        ifMatch: String? = mail.ifMatch(),
    ): Answer = postAt("mail/${mail.id}/send", who, ifMatch, emptyMap<String, Any>())

    private fun status(
        mail: Answer,
        who: Member,
    ): String = get("mail/${mail.id}", who).body!!["status"]["key"].asText()

    private fun claim(
        firm: String,
        mail: Answer,
    ): String? =
        inFirm(firm) {
            jdbc
                .sql("select state from mail_send_claim where mail_id = ?")
                .param(UUID.fromString(mail.id))
                .query(String::class.java)
                .optional()
                .orElse(null)
        }

    private fun claimState(
        firm: String,
        mail: Answer,
        state: String,
        ageMinutes: Int = 0,
    ) {
        inFirm(firm) {
            jdbc
                .sql("update mail_send_claim set state = ?, claimed_at = claimed_at - make_interval(mins => ?) where mail_id = ?")
                .params(state, ageMinutes, UUID.fromString(mail.id))
                .update()
        }
    }

    private fun dueNow(
        firm: String,
        id: String,
    ) {
        inFirm(firm) {
            jdbc
                .sql("update mail set data = jsonb_set(data, '{sendAt}', to_jsonb(?::text)) where id = ?")
                .params(TEST_NOW.minusSeconds(1).toString(), UUID.fromString(id))
                .update()
        }
    }

    private fun unsure(
        firm: String,
        who: Member,
        mailbox: Answer,
    ): Answer {
        val mail = draft(who, mailbox)
        mailServer.failAfterAccept = true
        runCatching { send(mail, who) }
        mailServer.failAfterAccept = false
        mailServer.withId(mail.id).size shouldBe 1
        status(mail, who) shouldBe "send_check"
        claim(firm, mail) shouldBe "claimed"
        return mail
    }

    @Test
    fun `a failure after the server accepted the mail is never handed over again by send or by the sweep`() {
        val firm = newFirm()
        val accountant = accountant(firm)
        val mail = unsure(firm, accountant, liveMailbox(partner(firm)))

        val view = get("mail/${mail.id}", accountant)
        view.body!!["status"]["tone"].asText() shouldBe "warning"
        view.body!!["lock"]["reason"].asText() shouldBe "mail_sent"
        view.body!!["actions"].map { it["key"].asText() } shouldContainExactly listOf("confirm_sent", "confirm_not_sent")
        patch("mail/${mail.id}", accountant, view.ifMatch(), mapOf("body" to "Changed")).code shouldBe "record_locked"

        val again = send(mail, accountant, view.ifMatch())
        again.status shouldBe 409
        again.code shouldBe "send_needs_check"
        sending.runSchedule(50) shouldBe 0
        mailServer.withId(mail.id).size shouldBe 1
    }

    @Test
    fun `a scheduled mail that failed after acceptance is not swept again`() {
        val firm = newFirm()
        val accountant = accountant(firm)
        val mailbox = liveMailbox(partner(firm))
        val mail = draft(accountant, mailbox)
        val scheduled = postAt("mail/${mail.id}/send", accountant, mail.ifMatch(), mapOf("sendAt" to TEST_NOW.plusSeconds(3600).toString()))
        scheduled.status shouldBe 200
        dueNow(firm, mail.id)
        mailServer.failAfterAccept = true
        runCatching { sending.runSchedule(50) }
        mailServer.failAfterAccept = false
        mailServer.withId(mail.id).size shouldBe 1
        status(mail, accountant) shouldBe "send_check"
        sending.runSchedule(50) shouldBe 0
        sending.runSchedule(50) shouldBe 0
        mailServer.withId(mail.id).size shouldBe 1
    }

    @Test
    fun `a refusal before acceptance releases the claim and a normal retry sends, from the sweep too`() {
        val firm = newFirm()
        val accountant = accountant(firm)
        val mailbox = liveMailbox(partner(firm))
        val mail = draft(accountant, mailbox)
        mailServer.failing = true
        send(mail, accountant).code shouldBe "mail_unavailable"
        claim(firm, mail) shouldBe null
        status(mail, accountant) shouldBe "draft"
        mailServer.failing = false
        val retry = send(mail, accountant, get("mail/${mail.id}", accountant).ifMatch())
        retry.status shouldBe 200
        retry.body!!["status"]["key"].asText() shouldBe "sent"
        claim(firm, mail) shouldBe "sent"
        mailServer.withId(mail.id).size shouldBe 1

        val later = draft(accountant, mailbox)
        postAt("mail/${later.id}/send", accountant, later.ifMatch(), mapOf("sendAt" to TEST_NOW.plusSeconds(3600).toString()))
        dueNow(firm, later.id)
        mailServer.failing = true
        sending.runSchedule(50) shouldBe 0
        status(later, accountant) shouldBe "scheduled"
        claim(firm, later) shouldBe null
        mailServer.failing = false
        sending.runSchedule(50) shouldBe 1
        status(later, accountant) shouldBe "sent"
        mailServer.withId(later.id).size shouldBe 1
    }

    @Test
    fun `two sweeps at once hand a due mail over once`() {
        val firm = newFirm()
        val accountant = accountant(firm)
        val mailbox = liveMailbox(partner(firm))
        val mail = draft(accountant, mailbox)
        postAt("mail/${mail.id}/send", accountant, mail.ifMatch(), mapOf("sendAt" to TEST_NOW.plusSeconds(3600).toString()))
        dueNow(firm, mail.id)
        mailServer.delayMs = 300
        val pool = Executors.newFixedThreadPool(3)
        try {
            val results = pool.invokeAll(List(3) { Callable { sending.runSchedule(50) } }).map { it.get() }
            results.sum() shouldBe 1
        } finally {
            pool.shutdown()
        }
        mailServer.withId(mail.id).size shouldBe 1
        status(mail, accountant) shouldBe "sent"
    }

    @Test
    fun `a mail the server accepted is only finished by a repeated send, never handed over again`() {
        val firm = newFirm()
        val accountant = accountant(firm)
        val mail = unsure(firm, accountant, liveMailbox(partner(firm)))
        claimState(firm, mail, "accepted")
        val current = get("mail/${mail.id}", accountant)
        val done = send(mail, accountant, current.ifMatch())
        done.status shouldBe 200
        done.body!!["status"]["key"].asText() shouldBe "sent"
        claim(firm, mail) shouldBe "sent"
        mailServer.withId(mail.id).size shouldBe 1
    }

    @Test
    fun `a member settles an unknown outcome, not before the hand-over can be over and never when it was accepted`() {
        val firm = newFirm()
        val accountant = accountant(firm)
        val mail = unsure(firm, accountant, liveMailbox(partner(firm)))
        val fresh = get("mail/${mail.id}", accountant)
        val early = move("mail/${mail.id}", accountant, fresh.ifMatch(), "draft")
        early.status shouldBe 409
        early.code shouldBe "send_in_progress"

        claimState(firm, mail, "accepted", ageMinutes = 30)
        move("mail/${mail.id}", accountant, fresh.ifMatch(), "draft").code shouldBe "send_accepted"

        claimState(firm, mail, "claimed", ageMinutes = 0)
        claimState(firm, mail, "claimed", ageMinutes = 30)
        val back = move("mail/${mail.id}", accountant, fresh.ifMatch(), "draft")
        back.status shouldBe 200
        back.body!!["status"]["key"].asText() shouldBe "draft"
        claim(firm, mail) shouldBe null
        val resent = send(mail, accountant, back.ifMatch())
        resent.body!!["status"]["key"].asText() shouldBe "sent"
        mailServer.withId(mail.id).size shouldBe 2
    }

    @Test
    fun `a member who sees the mail did go out confirms it as sent and it is not sent again`() {
        val firm = newFirm()
        val accountant = accountant(firm)
        val mail = unsure(firm, accountant, liveMailbox(partner(firm)))
        val fresh = get("mail/${mail.id}", accountant)
        val sent = move("mail/${mail.id}", accountant, fresh.ifMatch(), "sent")
        sent.status shouldBe 200
        sent.body!!["status"]["key"].asText() shouldBe "sent"
        sent.body!!["data"]["sentAt"].isTextual shouldBe true
        claim(firm, mail) shouldBe "sent"
        sending.runSchedule(50) shouldBe 0
        mailServer.withId(mail.id).size shouldBe 1
        get("mail/${mail.id}/history", accountant).body!!["items"].map { it.path("to").asText() } shouldContain "send_check"
    }
}
