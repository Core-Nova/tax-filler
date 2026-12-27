package bg.taxfiller.practice.service

import bg.taxfiller.common.CurrencyCalendar
import bg.taxfiller.messaging.RecipientAudience
import bg.taxfiller.practice.event.PracticeEventRecorder
import bg.taxfiller.practice.model.Actor
import bg.taxfiller.practice.model.FeatureFlags
import bg.taxfiller.practice.model.ProposalKind
import bg.taxfiller.practice.model.RecordDataShape
import bg.taxfiller.practice.model.RecordTables
import bg.taxfiller.practice.model.StoredRecord
import bg.taxfiller.practice.repository.OutProposal
import bg.taxfiller.practice.repository.ProposalFlow
import bg.taxfiller.practice.repository.TermEnding
import bg.taxfiller.records.AccessProjection
import bg.taxfiller.records.HistoryKind
import bg.taxfiller.records.HistoryLine
import bg.taxfiller.records.RecordRef
import com.fasterxml.jackson.databind.node.JsonNodeFactory
import com.fasterxml.jackson.databind.node.ObjectNode
import java.math.BigDecimal
import java.math.RoundingMode
import java.time.Clock
import java.time.LocalDate
import java.time.ZoneId
import java.time.temporal.ChronoUnit
import java.util.UUID

/** What the sweep reads and writes besides the clock: the record store, the acceptance register, the member projection and the events. */
data class ProposalSweepParts(
    val store: RecordStore,
    val shape: RecordDataShape,
    val flow: ProposalFlow,
    val projection: AccessProjection,
    val events: PracticeEventRecorder,
    val currencies: CurrencyCalendar,
)

/** How the sweep behaves: the most reminders to send, how many days before a term ends the renewal draft is made, and the fee change it applies. */
data class ProposalSweepSettings(
    val reminderMax: Int = 6,
    val renewalLeadDays: Int = 60,
    /** Percent added to each renewed fee (decimal, `0` leaves it); the firm edits the draft before it goes out. */
    val renewalPercent: BigDecimal = BigDecimal.ZERO,
)

/**
 * The daily sweep of proposals (AF32, flag `firm.proposals`, per firm), in Europe/Sofia days:
 * 1. a proposal out for signature whose `validUntil` has passed becomes `expired` (history names `system`) and its
 *    lead is told (`practice.proposal.expired`);
 * 2. a proposal still out is reminded to the client's portal contacts on day 3, day 7 and then every seventh day after
 *    sending, at most [ProposalSweepSettings.reminderMax] times (`practice.proposal.reminder`); a reminder stops with
 *    the move to signed, declined, withdrawn or expired because only open proposals are read, and a slot is written
 *    to `proposal_reminder` so a rerun, a restart or a second replica sends nothing twice (a client with no contact
 *    account yet is left unmarked and gets the current slot once one exists, never a burst);
 * 3. an active engagement whose term (`to`) ends within the lead days is renewed once per term in a draft `renewal`
 *    proposal of its client group (all due engagements of the client in one), from the day after the term, for a year,
 *    each line with `previousFee` and the fee changed by the configured percent (HALF_UP, two decimals); the lead is
 *    told (`practice.proposal.renewal_ready`). An engagement whose fee currency differs from the new term's year
 *    (the euro changeover) is not renewed here: nothing is converted, the firm writes that renewal by hand.
 * Ids only in every payload; the firm reviews, edits and sends the draft like any other.
 */
class ProposalSweepService(
    private val parts: ProposalSweepParts,
    private val transactions: FirmTransactions,
    private val flags: FeatureFlags,
    private val settings: ProposalSweepSettings,
    private val clock: Clock,
) {
    private val flow = parts.flow
    private val store = parts.store

    /** One pass for today in Sofia; returns how many things it did (expiries, reminders, renewal drafts). */
    fun runOnce(): Int = runOn(LocalDate.now(clock.withZone(SOFIA)))

    fun runOn(today: LocalDate): Int {
        val open = transactions.withoutFirm { flow.firmsWithOpenProposals() }
        val terms = transactions.withoutFirm { flow.firmsWithTermEndingBy(today.plusDays(settings.renewalLeadDays.toLong())) }
        return (open + terms)
            .distinct()
            .filter { flags.enabled(FeatureFlags.PROPOSALS, it.toString(), emptySet()) }
            .sumOf { firm -> transactions.inFirm(firm) { sweepFirm(firm, today) } }
    }

    private fun sweepFirm(
        firm: UUID,
        today: LocalDate,
    ): Int {
        var done = 0
        flow.openProposals(firm).forEach { proposal ->
            done += if (lapsed(proposal, today)) expire(firm, proposal) else remind(firm, proposal, today)
        }
        return done + renew(firm, today)
    }

    private fun lapsed(
        proposal: OutProposal,
        today: LocalDate,
    ): Boolean = proposal.validUntil?.isBefore(today) == true

    private fun expire(
        firm: UUID,
        proposal: OutProposal,
    ): Int {
        val current = store.reader.findForUpdate(ProposalKind.table, firm, proposal.id)?.let(store.rows::toModel) ?: return 0
        val move = ProposalKind.commands.move(current.status, ProposalKind.EXPIRED, Unit)
        val now = clock.instant()
        store.writer.update(
            ProposalKind.table,
            store.rows.toRow(current.copy(version = current.version + 1, status = move.to, updatedAt = now)),
        )
        store.activity.add(
            RecordRef(firm, ProposalKind.type, proposal.id),
            HistoryLine(now, Actor.SYSTEM_ID, HistoryKind.TRANSITION, from = current.status, to = move.to),
        )
        tellLead(firm, proposal.clientId, EXPIRED, mapOf(PROPOSAL_ID to proposal.id.toString(), CLIENT_ID to proposal.clientId.toString()))
        return 1
    }

    private fun remind(
        firm: UUID,
        proposal: OutProposal,
        today: LocalDate,
    ): Int {
        val sent = proposal.sentAt ?: return 0
        val slot = slotOf(ChronoUnit.DAYS.between(LocalDate.ofInstant(sent, SOFIA), today))
        if (slot < 1 || slot > settings.reminderMax || slot <= flow.lastSlot(proposal.id)) return 0
        val accounts = flow.portalAccounts(firm, proposal.clientId)
        if (accounts.isEmpty() || !flow.markSlot(firm, proposal.id, slot, clock.instant())) return 0
        val refs = mapOf(PROPOSAL_ID to proposal.id.toString(), CLIENT_ID to proposal.clientId.toString())
        parts.events.notifyRequested(firm, REMINDER, accounts, refs, RecipientAudience.CONTACT)
        return 1
    }

    private fun renew(
        firm: UUID,
        today: LocalDate,
    ): Int {
        val due =
            flow
                .termsEndingBy(firm, today.plusDays(settings.renewalLeadDays.toLong()))
                .filter { !flow.renewalMade(it.id, it.to) && renewable(it) }
        return due.groupBy { it.clientId }.entries.sumOf { (client, terms) -> draft(firm, client, terms) }
    }

    /** Whether the fee is in the currency of the year the new term starts in (the pack's currency); nothing is converted. */
    private fun renewable(term: TermEnding): Boolean = term.currency == parts.currencies.currencyOf(term.to.plusDays(1).year)

    private fun draft(
        firm: UUID,
        clientId: UUID,
        terms: List<TermEnding>,
    ): Int {
        val now = clock.instant()
        val data = NODES.objectNode()
        data.put(CLIENT_ID, clientId.toString()).put(TITLE, RENEWAL_TITLE).put(KIND, RENEWAL)
        data.put(ProposalRules.VALID_UNTIL, terms.minOf { it.to }.toString())
        val lines = data.putArray(ProposalRules.LINES)
        terms.forEach { lines.add(line(firm, it)) }
        FeeTerms.total(lines, data)?.let { data.set<ObjectNode>(ProposalRules.TOTAL, it) }
        val record =
            StoredRecord(UUID.randomUUID(), firm, clientId, 1, ProposalKind.DRAFT, parts.shape.normalise(ProposalKind.type, data), now, now)
        store.writer.insert(ProposalKind.table, store.rows.toRow(record))
        store.activity.add(RecordRef(firm, ProposalKind.type, record.id), HistoryLine(now, Actor.SYSTEM_ID, HistoryKind.CREATED))
        terms.forEach { flow.addRenewal(firm, it.id, it.to, record.id, now) }
        tellLead(firm, clientId, RENEWAL_READY, mapOf(PROPOSAL_ID to record.id.toString(), CLIENT_ID to clientId.toString()))
        return 1
    }

    private fun line(
        firm: UUID,
        term: TermEnding,
    ): ObjectNode {
        val previous = BigDecimal(term.amount)
        val fee = RenewalFees.changed(previous, settings.renewalPercent)
        val from = term.to.plusDays(1)
        val line = NODES.objectNode()
        line.put(ProposalRules.SERVICE_KEY, term.serviceKey).put(ProposalRules.ENTITY_ID, term.entityId)
        line.put(ProposalRules.FROM, from.toString()).put("to", from.plusYears(1).minusDays(1).toString())
        line.put("engagementId", term.id.toString())
        line.set<ObjectNode>(ProposalRules.FEE, NODES.objectNode().put(AMOUNT, fee.toPlainString()).put(CURRENCY, term.currency))
        line.set<ObjectNode>(
            "previousFee",
            NODES.objectNode().put(AMOUNT, previous.setScale(2).toPlainString()).put(CURRENCY, term.currency),
        )
        store.reader.find(RecordTables.ENGAGEMENT, firm, term.id)?.let {
            FeeTerms.renew(store.rows.toModel(it).data, line, settings.renewalPercent)
        }
        return line
    }

    /** The lead of the client group, only while an active member; nobody else is told, and an unassigned client is told to no one. */
    private fun tellLead(
        firm: UUID,
        clientId: UUID,
        key: String,
        refs: Map<String, String>,
    ) {
        val lead = flow.leadOf(firm, clientId)?.takeIf { it.isNotBlank() && parts.projection.isActiveMember(firm, it) } ?: return
        parts.events.notifyRequested(firm, key, listOf(lead), refs, RecipientAudience.MEMBER)
    }

    companion object {
        const val REMINDER = "practice.proposal.reminder"
        const val EXPIRED = "practice.proposal.expired"
        const val RENEWAL_READY = "practice.proposal.renewal_ready"
        const val PROPOSAL_ID = "proposalId"
        const val CLIENT_ID = "clientId"
        private const val TITLE = "title"
        private const val KIND = "kind"
        private const val RENEWAL = "renewal"
        private const val RENEWAL_TITLE = "Yearly renewal"
        private val NODES = JsonNodeFactory.instance
        private const val AMOUNT = "amount"
        private const val CURRENCY = "currency"
        private const val FIRST_DAY = 3L
        private const val SECOND_DAY = 7L
        private val SOFIA: ZoneId = ZoneId.of("Europe/Sofia")

        /** The reminder slot [days] after sending: 0 before day 3, 1 from day 3, 2 from day 7, then one more every seventh day. */
        fun slotOf(days: Long): Int =
            when {
                days < FIRST_DAY -> 0
                days < SECOND_DAY -> 1
                else -> 2 + ((days - SECOND_DAY) / SECOND_DAY).toInt()
            }
    }
}

/** The fee of a renewal line: decimal, never a double. */
object RenewalFees {
    private val HUNDRED = BigDecimal(100)

    /** [previous] plus [percent] percent, rounded half up to two decimals; [percent] zero keeps it. */
    fun changed(
        previous: BigDecimal,
        percent: BigDecimal,
    ): BigDecimal = previous.multiply(BigDecimal.ONE + percent.divide(HUNDRED)).setScale(2, RoundingMode.HALF_UP)
}
