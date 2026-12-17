package bg.taxfiller.notification.service

import bg.taxfiller.notification.model.AccountNotice
import bg.taxfiller.notification.model.NoticeCommand

/**
 * Notices to a person's own account (O05: verified, document read, approval requested, access granted or ended). Each
 * becomes a catalogue command without a firm ([NoticeCommand.NO_FIRM]), so the same rules apply as for the firm services'
 * commands: the flag `notifications.account_events`, the account's own settings per channel and quiet hours, one delivery
 * record per (event, account, channel) so a redelivered event sends nothing twice, and the in-app list. Ids only.
 */
class AccountNoticeService(
    private val requests: NoticeRequestService,
    private val deliveries: DeliveryService,
) {
    /** Returns how many delivery records were made; sends what is due at once. */
    fun handle(notices: List<AccountNotice>): Int {
        val made =
            notices.sumOf {
                requests.handle(NoticeCommand(it.eventId, NoticeCommand.NO_FIRM, it.key, listOf(it.accountId.toString()), it.refs))
            }
        if (made > 0) deliveries.runDue()
        return made
    }
}
