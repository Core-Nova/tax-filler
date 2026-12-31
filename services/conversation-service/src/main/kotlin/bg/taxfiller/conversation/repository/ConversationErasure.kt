package bg.taxfiller.conversation.repository

import bg.taxfiller.records.erasure.Erased
import bg.taxfiller.records.erasure.ErasurePlan
import bg.taxfiller.records.erasure.GoesWith
import bg.taxfiller.records.erasure.Stays
import bg.taxfiller.records.erasure.TableRule

/**
 * V48 (ADR 0007): what the deletion of a firm or of one client group does with every table of conversation-service. A
 * message belongs to the client group of its thread even where its own row does not name it. Attachments are
 * document-service's.
 */
object ConversationErasure {
    private const val THREADS = "select id from thread where firm_id = :firm and client_id = :client"
    private const val MAILS = "select id from mail where firm_id = :firm and client_id = :client"
    private const val MESSAGES =
        "select id from message where firm_id = :firm and (client_id = :client or data ->> 'threadId' in " +
            "(select id::text from thread where firm_id = :firm and client_id = :client))"
    private const val RECORDS =
        "$THREADS union all $MAILS union all $MESSAGES " +
            "union all select id from triage_item where firm_id = :firm and client_id = :client " +
            "union all select id from comment where firm_id = :firm and client_id = :client " +
            "union all select id from feedback where firm_id = :firm and client_id = :client"

    private fun ofThreads(vararg tables: String): List<Erased> = tables.map { Erased(it, "firm_id = :firm and thread_id in ($THREADS)") }

    private fun ofMails(vararg tables: String): List<Erased> = tables.map { Erased(it, "firm_id = :firm and mail_id in ($MAILS)") }

    private val DETAILS: List<TableRule> =
        listOf(
            Erased("sealed_content", "firm_id = :firm and record_id in ($RECORDS)"),
            Erased("record_activity", "firm_id = :firm and record_id in ($RECORDS)"),
            ErasurePlan.IDEMPOTENCY_KEYS,
            ErasurePlan.OUTBOX,
            Erased(
                "inbound_message",
                "firm_id = :firm and (thread_id in ($THREADS) or triage_item_id in " +
                    "(select id from triage_item where firm_id = :firm and client_id = :client))",
            ),
        ) + ofThreads("reply_token", "mail_header", "thread_member_read", "absence_notice") +
            ofMails("outbound_message", "delivery_event", "mail_send_claim") +
            GoesWith("feedback_prompt_day", "feedback") + GoesWith("mailbox_token", "mailbox")

    private val RECORD_TABLES: List<TableRule> =
        listOf(Erased("message", "firm_id = :firm and id in ($MESSAGES)")) +
            ErasurePlan.ofClient("triage_item", "comment", "mail", "feedback", "thread", "client_lead", "template")

    private val OF_THE_FIRM: List<TableRule> =
        ErasurePlan.firmOnly("the firm's own settings", "inbox_settings", "firm_mail_settings") +
            Erased("mailbox", Erased.OF_CLIENT) +
            ErasurePlan.firmOnly(ErasurePlan.MEMBERS, "member_directory", "member_absence")

    val PLAN =
        ErasurePlan(
            DETAILS + RECORD_TABLES + OF_THE_FIRM + ErasurePlan.ACCESS + ErasurePlan.MARK + ErasurePlan.FLYWAY +
                Stays(
                    "retired_mail_address",
                    "a hash of the firm's address name, so that no other firm gets the mail its clients still send there",
                ),
        )
}
