package bg.taxfiller.accounting.service

import bg.taxfiller.accounting.model.AccountingSettings
import bg.taxfiller.accounting.model.Caller
import bg.taxfiller.accounting.model.month.MonthMove
import bg.taxfiller.accounting.model.month.Step
import bg.taxfiller.accounting.repository.MemberStore
import bg.taxfiller.accounting.repository.SettingStore
import bg.taxfiller.records.RecordChangedException

/** The firm's choices for its bookkeeping, and who is there to approve. */
class SettingService(
    private val settings: SettingStore,
    private val members: MemberStore,
    private val support: RecordSupport,
) {
    fun get(caller: Caller): AccountingSettings = support.transactions.inFirm(caller.firmId) { settings.find(caller.firmId) }

    /** Changes the settings read at [version] (0: nobody changed them yet). */
    fun change(
        caller: Caller,
        version: Int,
        requireApproval: Boolean,
    ): AccountingSettings =
        support.transactions.inFirm(caller.firmId) {
            val current = settings.find(caller.firmId)
            if (version != current.version) throw RecordChangedException(current.version)
            val changed = AccountingSettings(current.version + 1, requireApproval, support.now(), caller.actorId)
            if (!settings.save(caller.firmId, changed)) throw RecordChangedException(settings.find(caller.firmId).version)
            changed
        }

    /** Whether a second person must approve a month; in the caller's transaction. */
    fun approvalRequired(caller: Caller): Boolean = settings.find(caller.firmId).requireApproval

    /** Whether [caller] is the only active member identity announced for the firm; in the caller's transaction. */
    fun soleMember(caller: Caller): Boolean = members.active(caller.firmId) == listOf(caller.sub)

    /** What a move of a month in [status], [checked] by somebody or not yet, is decided on; in the caller's transaction. */
    fun monthMove(
        caller: Caller,
        status: String,
        checked: Step?,
    ) = MonthMove(caller, status, checked?.by, approvalRequired(caller)) { soleMember(caller) }
}
