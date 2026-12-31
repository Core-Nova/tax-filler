package bg.taxfiller.notification.repository

import bg.taxfiller.records.erasure.Erased
import bg.taxfiller.records.erasure.ErasurePlan
import bg.taxfiller.records.erasure.Rewritten
import bg.taxfiller.records.erasure.Stays
import bg.taxfiller.records.erasure.TableRule

/**
 * V48 (ADR 0007): what the deletion of a firm or of one client group does with every table of notification-service. A
 * notice names records by id only; people keep their own settings, which go with their account.
 */
object NotificationErasure {
    private val OF_THE_FIRM: List<TableRule> =
        listOf(
            Erased("notification_delivery", "firm_id = :firm and refs ->> 'clientId' = :client::text"),
            Erased("notification_mute", "firm_id = :firm and kind = 'client' and source_id = :client"),
        ) +
            ErasurePlan.firmOnly("a member's or the firm's own choice, no client group in it", "notification_firm_mode") +
            ErasurePlan.firmOnly("the firm's own choice, no client group in it", "notification_firm_default") + ErasurePlan.OUTBOX

    private val OF_ACCOUNTS: List<TableRule> =
        listOf(
            "message_log",
            "erased_user",
            "notification_preference",
            "notification_setting",
            "device_token",
            "push_ticket",
            "email_suppression",
            "email_preference",
            "notification_digest",
            "text_preference",
        ).map { Stays(it, "a person's account, not the firm's: it goes with the account") }

    private val OF_THE_SERVICE: List<TableRule> =
        listOf(
            "email_event",
            "text_stop",
            "text_event",
        ).map { Stays(it, "ids of a provider's messages or a hash of a phone, no firm in it") } +
            Stays("text_cost", "what a text message cost the platform; the firm is taken out of it")

    val PLAN =
        ErasurePlan(
            OF_THE_FIRM + OF_ACCOUNTS + OF_THE_SERVICE + ErasurePlan.MARK + ErasurePlan.FLYWAY,
            listOf(Rewritten("text_cost", "firm_id = null", ofFirm = "firm_id = :firm")),
        )
}
