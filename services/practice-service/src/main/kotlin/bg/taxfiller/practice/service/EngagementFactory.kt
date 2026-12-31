package bg.taxfiller.practice.service

import bg.taxfiller.practice.event.EngagementFacts
import bg.taxfiller.practice.model.Actor
import bg.taxfiller.practice.model.EngagementKind
import bg.taxfiller.practice.model.RecordDataShape
import bg.taxfiller.practice.model.StoredRecord
import bg.taxfiller.records.HistoryKind
import bg.taxfiller.records.HistoryLine
import bg.taxfiller.records.RecordRef
import com.fasterxml.jackson.databind.JsonNode
import com.fasterxml.jackson.databind.node.ObjectNode
import java.time.Clock
import java.time.LocalDate
import java.time.temporal.ChronoUnit
import java.util.UUID

/**
 * The engagements a signed proposal makes, in the transaction of the signature: one per line, for the line's entity
 * (or the proposal's), from the line's date (or the day it was signed), at the line's fee, with `proposalId` set and
 * the line's `period` when it names one (AF59: the tax year of a personal return) and its fee unit and terms (TX04).
 * V44: with `notBefore` (a consumer's contract that waited for its withdrawal period) no line starts earlier; one whose term
 * would be over by then keeps its length instead.
 * Each is announced as `practice.engagement.created.v1` and returned as the facts it named; nobody acted, so history and events name the system.
 */
class EngagementFactory(
    private val store: RecordStore,
    private val shape: RecordDataShape,
    private val catalogue: ServiceCatalogue,
    private val events: EngagementEvents,
    private val clock: Clock,
) {
    fun fromProposal(
        proposal: StoredRecord,
        signedOn: LocalDate,
        notBefore: LocalDate? = null,
    ): List<EngagementFacts> {
        val proposalEntity =
            proposal.data
                .path(ProposalRules.ENTITY_ID)
                .takeIf { it.isTextual }
                ?.asText()
        return proposal.data.path(ProposalRules.LINES).mapNotNull { line ->
            val entityId = line.path(ProposalRules.ENTITY_ID).takeIf { it.isTextual }?.asText() ?: proposalEntity
            entityId?.let { create(proposal, line, it, LineTerm.of(line, signedOn, notBefore)) }
        }
    }

    private fun create(
        proposal: StoredRecord,
        line: JsonNode,
        entityId: String,
        term: LineTerm,
    ): EngagementFacts {
        val serviceKey = line.path(ProposalRules.SERVICE_KEY).asText()
        val recurrence =
            catalogue
                .find(proposal.firmId, serviceKey)
                ?.data
                ?.path(ServiceCatalogue.RECURRENCE)
                ?.asText()
        val data =
            proposal.data
                .objectNode()
                .put(ENTITY_ID, entityId)
                .put(SERVICE_KEY, serviceKey)
                .put(FROM, term.from.toString())
                .put(FEE_UNIT, if (recurrence == null || recurrence == NONE) ONE_OFF else PER_PERIOD)
                .put(PROPOSAL_ID, proposal.id.toString())
        term.to?.let { data.put(TO, it.toString()) }
        line.path(PERIOD).takeIf { it.isTextual }?.let { data.put(PERIOD, it.asText()) }
        data.set<ObjectNode>(FEE, line.path(ProposalRules.FEE).deepCopy())
        FeeTerms.copy(line, data)
        val now = clock.instant()
        val record =
            StoredRecord(
                UUID.randomUUID(),
                proposal.firmId,
                proposal.clientId,
                1,
                EngagementKind.ACTIVE,
                shape.normalise(EngagementKind.type, data),
                now,
                now,
            )
        store.writer.insert(EngagementKind.table, store.rows.toRow(record))
        store.activity.add(RecordRef(record.firmId, EngagementKind.type, record.id), HistoryLine(now, Actor.SYSTEM_ID, HistoryKind.CREATED))
        return events.created(null, record, term.from)
    }

    private companion object {
        const val ENTITY_ID = "entityId"
        const val SERVICE_KEY = "serviceKey"
        const val FROM = "from"
        const val TO = "to"
        const val PERIOD = "period"
        const val FEE = "fee"
        const val FEE_UNIT = "feeUnit"
        const val PROPOSAL_ID = "proposalId"
        const val NONE = "none"
        const val ONE_OFF = "one_off"
        const val PER_PERIOD = "per_period"
    }
}

/** The dates of the engagement a proposal line makes. */
private data class LineTerm(
    val from: LocalDate,
    val to: LocalDate?,
) {
    companion object {
        fun of(
            line: JsonNode,
            signedOn: LocalDate,
            notBefore: LocalDate?,
        ): LineTerm {
            val from = dateIn(line, ProposalRules.FROM) ?: signedOn
            val to = dateIn(line, "to")
            if (notBefore == null || !from.isBefore(notBefore)) return LineTerm(from, to)
            val moved = to?.takeIf { it.isBefore(notBefore) }?.plusDays(ChronoUnit.DAYS.between(from, notBefore))
            return LineTerm(notBefore, moved ?: to)
        }
    }
}
