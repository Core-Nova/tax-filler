package bg.taxfiller.practice.service

import bg.taxfiller.practice.model.Caller
import bg.taxfiller.practice.model.EngagementKind
import bg.taxfiller.practice.model.FeatureFlags
import bg.taxfiller.practice.model.ProposalKind
import bg.taxfiller.practice.model.RecordView
import bg.taxfiller.practice.model.ValidationFailedException
import bg.taxfiller.records.HistoryKind
import bg.taxfiller.records.HistoryLine
import bg.taxfiller.records.IfMatch
import bg.taxfiller.records.RecordRef
import bg.taxfiller.web.NotFoundException
import com.fasterxml.jackson.databind.node.ObjectNode
import java.math.BigDecimal
import java.util.UUID

/**
 * A percent fee change on a draft (AF32, flag `firm.proposals`): every line that has a `previousFee` (a renewal's lines)
 * gets `previousFee` plus the percent, decimal, two places half up; the total is recomputed. Only a draft moves (else
 * 409 `record_locked` / `transition_not_allowed`), `If-Match` is required, a percent outside -50 to 100 is 400. The
 * history line names the field (`lines`) only. The fee-change letter for the client is drafted in the same transaction
 * ([FeeLetterDrafting]; a date inside the notice period is 400 `notice_period`, nothing changes then). The client then
 * signs the proposal: that is the acceptance, there is no second one. `proposal.write` was decided before the handler.
 */
class ProposalFeeChangeService(
    core: RecordCore,
    private val flags: FeatureFlags,
    private val letters: FeeLetterDrafting,
) {
    private val store = core.store
    private val transactions = core.transactions
    private val views = core.views
    private val clock = core.clock

    fun apply(
        caller: Caller,
        id: UUID,
        ifMatch: String?,
        percent: BigDecimal,
    ): RecordView =
        transactions.inFirm(caller.firmId) {
            if (!flags.enabled(FeatureFlags.PROPOSALS, caller.firmId.toString(), emptySet())) throw NotFoundException()
            if (percent < MIN || percent > MAX) throw ValidationFailedException("percent", "out_of_range")
            val current =
                store.reader.findForUpdate(ProposalKind.table, caller.firmId, id)?.let(store.rows::toModel) ?: throw NotFoundException()
            IfMatch.require(ifMatch, current.version)
            views.requireMovable(ProposalKind, current)
            if (current.status !=
                ProposalKind.DRAFT
            ) {
                throw bg.taxfiller.records.TransitionNotAllowedException(current.status, ProposalKind.DRAFT)
            }
            val data = current.data.deepCopy()
            data.path(ProposalRules.LINES).forEach { line -> changeLine(caller, line as ObjectNode, percent) }
            val total = FeeTerms.total(data.path(ProposalRules.LINES), data)
            if (total == null) data.remove(ProposalRules.TOTAL) else data.set<ObjectNode>(ProposalRules.TOTAL, total)
            val now = clock.instant()
            letters.draft(LetterSubject(caller.firmId, current.clientId, id, data, now))
            val updated = current.copy(version = current.version + 1, data = data, updatedAt = now)
            store.writer.update(ProposalKind.table, store.rows.toRow(updated))
            store.activity.add(
                RecordRef(caller.firmId, ProposalKind.type, id),
                HistoryLine(now, caller.actorId, HistoryKind.EDITED, changes = listOf(ProposalRules.LINES)),
            )
            views.view(ProposalKind, caller, updated)
        }

    private fun changeLine(
        caller: Caller,
        line: ObjectNode,
        percent: BigDecimal,
    ) {
        val previous = line.path("previousFee").takeIf { it.isObject } ?: return
        val fee = RenewalFees.changed(BigDecimal(previous.path("amount").asText("0")), percent)
        (line.path(ProposalRules.FEE) as? ObjectNode)?.put("amount", fee.toPlainString())
        // from the engagement the line renews, so a second change starts from the same terms as the fee does
        val engagement = uuidIn(line, "engagementId")?.let { store.reader.find(EngagementKind.table, caller.firmId, it) } ?: return
        FeeTerms.renew(store.rows.toModel(engagement).data, line, percent)
    }

    private companion object {
        val MIN = BigDecimal(-50)
        val MAX = BigDecimal(100)
    }
}
