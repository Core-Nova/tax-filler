package bg.taxfiller.billing.service

import bg.taxfiller.billing.model.BillingPermissions
import bg.taxfiller.billing.model.ExtraWorkKind
import bg.taxfiller.billing.model.StoredRecord
import bg.taxfiller.billing.model.TransitionContext
import bg.taxfiller.billing.model.ValidationFailedException
import bg.taxfiller.billing.repository.InvoiceLinks
import bg.taxfiller.common.CurrencyCalendar
import bg.taxfiller.records.Transition
import bg.taxfiller.records.TransitionNotAllowedException
import com.fasterxml.jackson.databind.node.ObjectNode
import java.time.LocalDate

/**
 * Extra work: a new piece names a client group the caller may invoice (a hidden one is 400 `not_found`), which never
 * changes; its amount is in the currency of its work date's year (400 `wrong_currency`). Work a draft invoice carries is
 * neither written off (409 `transition_not_allowed`, and not offered) nor deleted (`on_invoice`); only open work is
 * deleted (`not_open`). A write-off's reason is its history note.
 */
class ExtraWorkRules(
    private val clients: ClientReferences,
    private val links: InvoiceLinks,
    /** The currency of a work date's year (CY06), configured from the country's packs. */
    private val currencies: CurrencyCalendar,
) : RecordRules {
    override val type = ExtraWorkKind.type

    override fun prepare(draft: Draft): ObjectNode {
        val data = draft.data.deepCopy()
        val before = draft.before
        val sent = uuidIn(data, ExtraWorkKind.CLIENT_ID)
        if (before == null) {
            val clientId = sent ?: throw ValidationFailedException(ExtraWorkKind.CLIENT_ID, "required")
            clients.requireClient(draft.caller, clientId, BillingPermissions.INVOICE_ISSUE)
        } else {
            clients.requireSameClient(before, sent)
        }
        val year = LocalDate.parse(data.path(ExtraWorkKind.WORK_DATE).asText()).year
        if (data.path(ExtraWorkKind.AMOUNT).path(CURRENCY).asText() != currencies.currencyOf(year)) {
            throw ValidationFailedException("${ExtraWorkKind.AMOUNT}.$CURRENCY", "wrong_currency")
        }
        return data
    }

    override fun moving(
        context: TransitionContext,
        move: Transition<TransitionContext>,
    ): ObjectNode {
        if (move.key == ExtraWorkKind.WRITEOFF && onDraft(context.record)) {
            throw TransitionNotAllowedException(context.record.status, move.to)
        }
        reasonOf(context)
        return context.record.data
    }

    override fun moveNote(context: TransitionContext): String? =
        if (context.record.status ==
            ExtraWorkKind.OPEN
        ) {
            reasonOf(context)
        } else {
            null
        }

    override fun deleteBlocker(record: StoredRecord): String? =
        when {
            record.status != ExtraWorkKind.OPEN -> NOT_OPEN
            onDraft(record) -> ON_INVOICE
            else -> null
        }

    override fun offers(
        record: StoredRecord,
        key: String,
    ): Boolean = key != ExtraWorkKind.WRITEOFF || !onDraft(record)

    private fun onDraft(record: StoredRecord): Boolean = links.draftsCarrying(record.firmId, record.id, null).isNotEmpty()

    /** The write-off's reason (`input.reason`, optional): 400 when it is longer than a history note may be. */
    private fun reasonOf(context: TransitionContext): String? {
        val reason = textIn(context.input, ExtraWorkKind.REASON) ?: return null
        if (reason.length > MAX_REASON) throw ValidationFailedException("input.reason", "too_long")
        return reason
    }

    private companion object {
        const val CURRENCY = "currency"
        const val MAX_REASON = 500
        const val NOT_OPEN = "not_open"
        const val ON_INVOICE = "on_invoice"
    }
}
