package bg.taxfiller.billing.service

import bg.taxfiller.billing.event.BillingEventRecorder
import bg.taxfiller.billing.event.NotifyCommand
import bg.taxfiller.billing.model.BillingPermissions
import bg.taxfiller.billing.model.Caller
import bg.taxfiller.billing.model.InvoiceKind
import bg.taxfiller.billing.model.OverpaymentException
import bg.taxfiller.billing.model.PaymentEntry
import bg.taxfiller.billing.model.PaymentPageView
import bg.taxfiller.billing.model.PaymentQuery
import bg.taxfiller.billing.model.PaymentSources
import bg.taxfiller.billing.model.RecordView
import bg.taxfiller.billing.model.ReminderSources
import bg.taxfiller.billing.model.StoredRecord
import bg.taxfiller.billing.model.ValidationFailedException
import bg.taxfiller.billing.repository.PaymentStore
import bg.taxfiller.billing.repository.PortalDirectory
import bg.taxfiller.messaging.RecipientAudience
import bg.taxfiller.records.HistoryKind
import bg.taxfiller.records.HistoryLine
import bg.taxfiller.records.IfMatch
import bg.taxfiller.records.RecordRef
import bg.taxfiller.records.StoredAnswer
import bg.taxfiller.records.TransitionNotAllowedException
import bg.taxfiller.web.NotFoundException
import com.fasterxml.jackson.databind.ObjectMapper
import java.math.BigDecimal
import java.time.LocalDate
import java.time.ZoneId
import java.util.UUID

/** A payment recorded by hand: the invoice at the version read, the `Idempotency-Key` and the request as sent. */
data class PaymentCommand(
    val target: ChangeTarget,
    val key: UUID,
    val requestText: String,
    val entry: PaymentEntry,
)

/** What payments and reminders work with besides the record core: the settlement, the stores, the events. */
data class PaymentParts(
    val settlement: InvoiceSettlement,
    val payments: PaymentStore,
    val portal: PortalDirectory,
    val events: BillingEventRecorder,
    val json: ObjectMapper,
)

/**
 * Payments recorded by a member and the payments list, and payment reminders. A payment is taken for an issued, part
 * paid or overdue invoice (409 `transition_not_allowed` otherwise), above zero, in its currency (400 `wrong_currency`),
 * not in the future and not above what is open (422 `overpayment`); a retry with the same `Idempotency-Key` records
 * nothing new. A reminder asks notification-service to remind the client group's portal contacts
 * (`billing.invoice.reminder`, ids only) and leaves a history line; one invoice is reminded of at most once in the
 * configured interval and at most the configured number of times in the rolling period (429 `reminder_rate_limited`
 * with `nextAllowedAt`, [ReminderLimiter]).
 */
class PaymentService(
    core: RecordCore,
    private val parts: PaymentParts,
    private val reminders: ReminderLimiter,
) {
    private val store = core.store
    private val transactions = core.transactions
    private val views = core.views
    private val clock = core.clock

    fun record(command: PaymentCommand): RecordView {
        val caller = command.target.caller
        return transactions.inFirm(caller.firmId) {
            val previous = store.idempotency.previous(caller.firmId, command.key, command.requestText)
            val invoice =
                if (previous != null) {
                    find(
                        caller,
                        UUID.fromString(
                            parts.json
                                .readTree(previous.body)
                                .path(ID)
                                .asText(),
                        ),
                        forUpdate = false,
                    )
                } else {
                    recordNew(command)
                }
            views.view(InvoiceKind, caller, invoice)
        }
    }

    fun list(
        caller: Caller,
        query: PaymentQuery,
    ): PaymentPageView {
        val limit = OffsetCursor.checkedLimit(query.limit)
        val offset = OffsetCursor.offsetOf(query.cursor)
        val seeRestricted = caller.may(BillingPermissions.CLIENT_RESTRICTED_READ)
        return transactions.inFirm(caller.firmId) {
            val rows = parts.payments.page(caller.firmId, query, offset, caller.sub, seeRestricted)
            PaymentPageView(rows.take(limit), if (rows.size > limit) OffsetCursor.of(offset + limit) else null)
        }
    }

    /** `notify.requested` to the portal contacts of [id]'s client group; a history line names who asked. */
    fun remind(
        caller: Caller,
        id: UUID,
    ) {
        transactions.inFirm(caller.firmId) {
            // the row lock makes the limit's check and record one step: a second reminder waits here, then sees the first
            val invoice = find(caller, id, forUpdate = true)
            if (!InvoiceKind.isPayable(invoice)) throw TransitionNotAllowedException(invoice.status, InvoiceKind.PAID)
            reminders.admit(caller.firmId, invoice.id, clock.instant(), ReminderSources.MANUAL)
            val clientId = invoice.clientId ?: error("an invoice always has a client group")
            val contacts = parts.portal.contacts(caller.firmId, clientId, entityOf(invoice))
            if (contacts.isNotEmpty()) {
                val refs = mapOf(INVOICE_ID to invoice.id.toString(), CLIENT_ID to clientId.toString())
                parts.events.notifyRequested(
                    caller.eventActorId,
                    NotifyCommand(caller.firmId, REMINDER_EVENT, contacts, refs, RecipientAudience.CONTACT),
                )
            }
            val line = HistoryLine(clock.instant(), caller.actorId, HistoryKind.SYSTEM, note = REMINDER_NOTE)
            store.activity.add(RecordRef(caller.firmId, InvoiceKind.type, invoice.id), line)
        }
    }

    private fun recordNew(command: PaymentCommand): StoredRecord {
        val caller = command.target.caller
        val invoice = find(caller, command.target.id, forUpdate = true)
        IfMatch.require(command.target.ifMatch, invoice.version)
        if (!InvoiceKind.isPayable(invoice)) throw TransitionNotAllowedException(invoice.status, InvoiceKind.PAID)
        check(command.entry, invoice)
        val updated = parts.settlement.record(caller, invoice, command.entry, PaymentOrigin(PaymentSources.MANUAL, command.entry.reference))
        val answer = StoredAnswer(CREATED, parts.json.writeValueAsString(mapOf(ID to invoice.id)))
        store.idempotency.remember(caller.firmId, command.key, command.requestText, answer)
        return updated
    }

    private fun check(
        entry: PaymentEntry,
        invoice: StoredRecord,
    ) {
        if (entry.amount.signum() <= 0) throw ValidationFailedException(AMOUNT, "not_positive")
        if (entry.currency != parts.settlement.currencyOf(invoice)) throw ValidationFailedException(CURRENCY, "wrong_currency")
        if (entry.paidOn.isAfter(LocalDate.now(clock.withZone(SOFIA)))) throw ValidationFailedException(PAID_ON, "in_future")
        if (entry.amount > parts.settlement.open(invoice).max(BigDecimal.ZERO)) throw OverpaymentException()
    }

    private fun find(
        caller: Caller,
        id: UUID,
        forUpdate: Boolean,
    ): StoredRecord {
        val row =
            if (forUpdate) {
                store.reader.findForUpdate(InvoiceKind.table, caller.firmId, id)
            } else {
                store.reader.find(InvoiceKind.table, caller.firmId, id)
            }
        return row?.let(store.rows::toModel) ?: throw NotFoundException()
    }

    companion object {
        /** The notification key of a payment reminder to the client group's portal contacts. */
        const val REMINDER_EVENT = "billing.invoice.reminder"
        const val INVOICE_ID = "invoiceId"
        const val CLIENT_ID = "clientId"
        private const val REMINDER_NOTE = "reminder"
        private const val CREATED = 201
        private const val ID = "id"
        private const val AMOUNT = "amount.amount"
        private const val CURRENCY = "amount.currency"
        private const val PAID_ON = "paidOn"
        private val SOFIA: ZoneId = ZoneId.of("Europe/Sofia")

        /** The entity [invoice] is addressed to, or null when it names none. */
        fun entityOf(invoice: StoredRecord): String? =
            invoice.data
                .path(ENTITY_ID)
                .takeIf { it.isTextual }
                ?.asText()

        private const val ENTITY_ID = "entityId"
    }
}
