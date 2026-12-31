package bg.taxfiller.practice.service

import bg.taxfiller.practice.model.ConsumerAcceptance
import bg.taxfiller.practice.model.ConsumerInformation
import bg.taxfiller.practice.model.ConsumerInformationMissingException
import bg.taxfiller.practice.model.ConsumerTerms
import bg.taxfiller.practice.model.ContentChangedException
import bg.taxfiller.practice.model.EarlyStart
import bg.taxfiller.practice.model.FieldProblem
import bg.taxfiller.practice.model.FirmDetailsIncompleteException
import bg.taxfiller.practice.model.ProposalKind
import bg.taxfiller.practice.model.RecordTables
import bg.taxfiller.practice.model.StoredRecord
import bg.taxfiller.practice.model.ValidationFailedException
import bg.taxfiller.practice.repository.ConsumerContractStore
import bg.taxfiller.practice.repository.LegalDetailsStore
import com.fasterxml.jackson.databind.node.ObjectNode
import java.time.Instant
import java.time.LocalDate
import java.util.UUID

/**
 * The information a private person must have before accepting a proposal (V44, ЗЗП чл. 47 `[verify]`): written and frozen
 * when the proposal is sent, quoted by its hash when it is accepted. Only a client group of kind `person`; every other is
 * left as before. Call in a transaction bound to the firm.
 */
class ConsumerInformationService(
    private val store: RecordStore,
    private val contracts: ConsumerContractStore,
    private val details: LegalDetailsStore,
    private val prices: ConsumerPrices,
    private val terms: ConsumerTerms,
) {
    /** Names the frozen information in [data] when the client is a private person; 409 `firm_details_incomplete` without a trader. */
    fun freeze(
        proposal: StoredRecord,
        data: ObjectNode,
        now: Instant,
    ) {
        if (!isPerson(proposal)) return
        val trader = details.find(proposal.firmId)
        if (!trader.complete) throw FirmDetailsIncompleteException(trader.missing())
        val facts = prices.facts(proposal.copy(data = data), trader, LocalDate.ofInstant(now, terms.zone))
        val information =
            ConsumerInformation(
                UUID.randomUUID(),
                proposal.firmId,
                proposal.id,
                ConsumerTexts.VERSION,
                ConsumerTexts.information(facts),
                facts,
                now,
            )
        contracts.addInformation(information)
        data.put(ProposalKind.CONSUMER_INFORMATION_ID, information.id.toString())
    }

    /** The information [proposal] was sent with, or null when it went to no private person. */
    fun of(proposal: StoredRecord): ConsumerInformation? =
        uuidIn(proposal.data, ProposalKind.CONSUMER_INFORMATION_ID)?.let(contracts::information)

    /**
     * Checks what a private person sends with the acceptance: the hash of the information shown (400 `required`, 409
     * `content_changed`) and the early-start statements, both or neither, in the versions shown (400). Null when the
     * proposal is no consumer's; 409 `consumer_information_missing` when it was sent before the information existed.
     */
    fun shown(
        proposal: StoredRecord,
        given: ConsumerAcceptance,
    ): ConsumerShown? {
        val information = of(proposal)
        if (information == null) {
            if (isPerson(proposal)) throw ConsumerInformationMissingException()
            return null
        }
        if (given.informationHash.isNullOrEmpty()) throw ValidationFailedException(HASH, "required")
        if (given.informationHash != information.hash) throw ContentChangedException()
        return ConsumerShown(information, earlyStart(information, given))
    }

    private fun earlyStart(
        information: ConsumerInformation,
        given: ConsumerAcceptance,
    ): EarlyStart? {
        val request = given.requestVersion
        val acknowledgement = given.acknowledgementVersion
        if (request == null && acknowledgement == null) return null
        val problems = mutableListOf<FieldProblem>()
        problem(request, information.facts.expressRequest.version)?.let { problems += FieldProblem(REQUEST, it) }
        problem(acknowledgement, information.facts.acknowledgement.version)?.let { problems += FieldProblem(ACKNOWLEDGEMENT, it) }
        if (problems.isNotEmpty()) throw ValidationFailedException(problems)
        return EarlyStart(request!!, acknowledgement!!)
    }

    private fun problem(
        given: String?,
        shown: String,
    ): String? =
        when (given) {
            null -> "required"
            shown -> null
            else -> "unknown_version"
        }

    private fun isPerson(proposal: StoredRecord): Boolean =
        store.reader
            .find(RecordTables.CLIENT_GROUP, proposal.firmId, proposal.clientId)
            ?.let(store.rows::toModel)
            ?.data
            ?.path(KIND)
            ?.asText() == PERSON

    private companion object {
        const val KIND = "kind"
        const val PERSON = "person"
        const val HASH = "consumerInformationHash"
        const val REQUEST = "expressRequest"
        const val ACKNOWLEDGEMENT = "withdrawalAcknowledgement"
    }
}

/** What the person was shown and whether they asked for an early start with it. */
data class ConsumerShown(
    val information: ConsumerInformation,
    val earlyStart: EarlyStart?,
)
