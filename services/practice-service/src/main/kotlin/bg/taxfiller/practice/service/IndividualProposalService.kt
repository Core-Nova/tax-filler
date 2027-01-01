package bg.taxfiller.practice.service

import bg.taxfiller.practice.model.Caller
import bg.taxfiller.practice.model.ContactKind
import bg.taxfiller.practice.model.EntityKind
import bg.taxfiller.practice.model.FeatureFlags
import bg.taxfiller.practice.model.FieldProblem
import bg.taxfiller.practice.model.PoaKind
import bg.taxfiller.practice.model.ProposalKind
import bg.taxfiller.practice.model.PublicService
import bg.taxfiller.practice.model.RecordTables
import bg.taxfiller.practice.model.RecordView
import bg.taxfiller.practice.model.StoredRecord
import bg.taxfiller.practice.model.ValidationFailedException
import bg.taxfiller.practice.repository.PublicPageStore
import bg.taxfiller.records.AbsenceCover
import bg.taxfiller.web.NotFoundException
import com.fasterxml.jackson.databind.node.JsonNodeFactory
import com.fasterxml.jackson.databind.node.ObjectNode
import java.time.LocalDate
import java.util.UUID

/**
 * AF62 (flag `portal.public_page`; off: 404): the fee proposal for a person who came through the firm's public page, in
 * one step. A draft with one line per live page service that has a default fee (`fee = defaultFee`, from today, for the
 * tax year asked as its `period`, so the engagement and work-service's job are for that year; for the
 * client group's person entity), the default letter and the client's first active contact as the signer; with the page's
 * `poaWithProposal`, a draft power of attorney for the NRA (scope `tax_authority`, held by the firm, capability `filing`)
 * too, which needs `poa.write` as any other. Both go through the record rules (client, entity, currency of the fee).
 * `proposal.write` on the client was decided before the handler. Which fee a firm charges stays the firm's catalogue.
 */
class IndividualProposalService(
    private val core: RecordCore,
    private val commands: RecordCommandService,
    private val pages: PublicPageStore,
    private val flags: FeatureFlags,
) {
    private val store = core.store

    fun create(
        caller: Caller,
        clientId: UUID,
        year: Int,
    ): RecordView {
        if (!flags.enabled(FeatureFlags.PUBLIC_PAGE, caller.firmId.toString(), emptySet())) throw NotFoundException()
        return core.transactions.inFirm(caller.firmId) {
            store.reader.find(RecordTables.CLIENT_GROUP, caller.firmId, clientId) ?: throw NotFoundException()
            val page = pages.find(caller.firmId)
            val services = pages.liveServices(caller.firmId, page.serviceIds).filter { it.feeAmount != null && it.feeCurrency != null }
            val entity = personOf(caller, clientId)
            val problems = mutableListOf<FieldProblem>()
            if (services.isEmpty()) problems += FieldProblem(LINES, "required")
            if (entity == null) problems += FieldProblem(ENTITY_ID, "required")
            if (problems.isNotEmpty()) throw ValidationFailedException(problems)
            val today = AbsenceCover.dayOf(core.clock.instant())
            val data = proposalData(clientId, entity!!.id, signerOf(caller, clientId), year, services, today)
            val proposal = commands.createIn(ProposalKind, caller, data)
            if (page.poaWithProposal) withProposal(commands.createIn(PoaKind, caller, poaData(clientId, entity.id)), proposal.id)
            core.views.view(ProposalKind, caller, proposal)
        }
    }

    /** Marks the power of attorney drafted with [proposalId] (read-only to members), so the notice to sign can link it. */
    private fun withProposal(
        poa: StoredRecord,
        proposalId: UUID,
    ) {
        val data = poa.data.deepCopy().put(PoaKind.PROPOSAL_ID, proposalId.toString())
        store.writer.update(PoaKind.table, store.rows.toRow(poa.copy(data = data)))
    }

    /** The client group's active person entity made first. */
    private fun personOf(
        caller: Caller,
        clientId: UUID,
    ): StoredRecord? =
        children(caller, RecordTables.ENTITY, clientId)
            .firstOrNull { it.status == EntityKind.initialStatus && it.data.path(ENTITY_KIND).asText() == PERSON }

    /** The client group's active contact made first (the person who signed up), or null: the firm names one before sending. */
    private fun signerOf(
        caller: Caller,
        clientId: UUID,
    ): UUID? = children(caller, RecordTables.CONTACT, clientId).firstOrNull { it.status == ContactKind.initialStatus }?.id

    private fun children(
        caller: Caller,
        table: String,
        clientId: UUID,
    ): List<StoredRecord> =
        store.reader
            .byClients(table, caller.firmId, listOf(clientId))
            .map(store.rows::toModel)
            .sortedBy { it.createdAt }

    @Suppress("LongParameterList") // the facts of one draft, each from another record
    private fun proposalData(
        clientId: UUID,
        entityId: UUID,
        signer: UUID?,
        year: Int,
        services: List<PublicService>,
        today: LocalDate,
    ): ObjectNode {
        val data =
            JsonNodeFactory.instance
                .objectNode()
                .put(CLIENT_ID, clientId.toString())
                .put(ENTITY_ID, entityId.toString())
                .put(TITLE, "$TITLE_BG $year")
                .put(LETTER, ProposalLetter.DEFAULT_BG)
        signer?.let { data.put(RECIPIENT_ID, it.toString()) }
        val lines = data.putArray(LINES)
        services.forEach { service ->
            val line =
                lines
                    .addObject()
                    .put(SERVICE_KEY, service.key)
                    .put(FROM, today.toString())
                    .put(PERIOD, year.toString())
            line.putObject(FEE).put(AMOUNT, service.feeAmount).put(CURRENCY, service.feeCurrency)
        }
        return data
    }

    private fun poaData(
        clientId: UUID,
        entityId: UUID,
    ): ObjectNode {
        val data =
            JsonNodeFactory.instance
                .objectNode()
                .put(CLIENT_ID, clientId.toString())
                .put(ENTITY_ID, entityId.toString())
                .put(SCOPE, TAX_AUTHORITY)
                .put(HOLDER_KIND, FIRM)
        data.putArray(CAPABILITIES).add(FILING)
        return data
    }

    private companion object {
        /** "Annual tax return" in Bulgarian, followed by the year; the firm may edit the draft. */
        const val TITLE_BG = "Годишна данъчна декларация за"
        const val CLIENT_ID = "clientId"
        const val ENTITY_ID = "entityId"
        const val ENTITY_KIND = "entityKind"
        const val PERSON = "person"
        const val TITLE = "title"
        const val LETTER = "letter"
        const val RECIPIENT_ID = "recipientId"
        const val LINES = "lines"
        const val SERVICE_KEY = "serviceKey"
        const val FROM = "from"
        const val PERIOD = "period"
        const val FEE = "fee"
        const val AMOUNT = "amount"
        const val CURRENCY = "currency"
        const val SCOPE = "scope"
        const val TAX_AUTHORITY = "tax_authority"
        const val HOLDER_KIND = "holderKind"
        const val FIRM = "firm"
        const val CAPABILITIES = "capabilities"
        const val FILING = "filing"
    }
}
