package bg.taxfiller.practice.service

import bg.taxfiller.messaging.RecipientAudience
import bg.taxfiller.practice.event.PracticeEventRecorder
import bg.taxfiller.practice.model.StoredRecord
import bg.taxfiller.practice.repository.MemberDirectory
import bg.taxfiller.practice.repository.ProposalFlow
import bg.taxfiller.records.AccessProjection
import java.util.UUID

/**
 * Tells the firm what a client did (`notify.requested`, audience member): the client group's lead while an active member,
 * else the firm's active partners, so a withdrawal never goes unheard. Ids only in the refs.
 */
class MemberNotices(
    private val flow: ProposalFlow,
    private val projection: AccessProjection,
    private val members: MemberDirectory,
    private val events: PracticeEventRecorder,
) {
    fun tell(
        firmId: UUID,
        clientId: UUID,
        key: String,
        refs: Map<String, UUID>,
    ) {
        val lead = flow.leadOf(firmId, clientId)?.takeIf { it.isNotBlank() && projection.isActiveMember(firmId, it) }
        val people = lead?.let(::listOf) ?: members.activeWithRoles(firmId, setOf(PARTNER))
        if (people.isEmpty()) return
        events.notifyRequested(firmId, key, people, ids(clientId, refs), RecipientAudience.MEMBER)
    }

    /** The one portal contact [accountId], about something they did themselves. */
    fun tellContact(
        firmId: UUID,
        clientId: UUID,
        accountId: String,
        key: String,
        refs: Map<String, UUID>,
    ) = events.notifyRequested(firmId, key, listOf(accountId), ids(clientId, refs), RecipientAudience.CONTACT)

    private fun ids(
        clientId: UUID,
        refs: Map<String, UUID>,
    ): Map<String, String> = refs.mapValues { it.value.toString() } + (CLIENT_ID to clientId.toString())

    private companion object {
        const val PARTNER = "partner"
        const val CLIENT_ID = "clientId"
    }
}

/** The notices about a power of attorney the client decided on in the portal (V45). */
class PoaNotices(
    private val notices: MemberNotices,
) {
    /** To the firm (it now arranges the real signature) and to the contact, whose copy waits in the portal. */
    fun approved(
        poa: StoredRecord,
        accountId: String,
    ) {
        notices.tell(poa.firmId, poa.clientId, APPROVED, mapOf(POA_ID to poa.id))
        notices.tellContact(poa.firmId, poa.clientId, accountId, COPY, mapOf(POA_ID to poa.id))
    }

    fun withdrawn(poa: StoredRecord) = notices.tell(poa.firmId, poa.clientId, WITHDRAWN, mapOf(POA_ID to poa.id))

    companion object {
        const val APPROVED = "practice.poa.approved"
        const val WITHDRAWN = "practice.poa.withdrawn"
        const val COPY = "practice.poa.approval_copy"
        private const val POA_ID = "poaId"
    }
}
