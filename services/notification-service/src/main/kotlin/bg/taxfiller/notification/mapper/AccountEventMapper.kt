package bg.taxfiller.notification.mapper

import bg.taxfiller.notification.model.AccountEventKind
import bg.taxfiller.notification.model.AccountKeys
import bg.taxfiller.notification.model.AccountNotice
import com.fasterxml.jackson.databind.JsonNode
import java.util.UUID

/**
 * Turns an account event payload into the notices it means (O05). Tolerant reader: unknown fields are ignored; a
 * payload without the ids it needs gives no notice (the caller drops it). Only ids are read, never a name or an address.
 */
class AccountEventMapper {
    fun notices(
        kind: AccountEventKind,
        node: JsonNode,
    ): List<AccountNotice> =
        when (kind) {
            AccountEventKind.VERIFIED -> verified(node)
            AccountEventKind.DOCUMENT_READ -> documentRead(node)
            AccountEventKind.GRANT_CREATED -> granted(node)
            AccountEventKind.GRANT_REVOKED -> revoked(node)
        }

    private fun verified(node: JsonNode): List<AccountNotice> {
        val user = uuid(node, "userId") ?: return emptyList()
        val event = uuid(node, "eventId") ?: derived("verified", user)
        return listOf(AccountNotice(event, AccountKeys.VERIFIED, user))
    }

    /**
     * The event has no id (it predates the outbox): one notice per document, whatever the number of scans. A document
     * from an import (`source: import`, K19: one per row of a broker CSV the person just sent) gets none.
     */
    private fun documentRead(node: JsonNode): List<AccountNotice> {
        if (node.path("source").asText() == IMPORTED) return emptyList()
        val owner = uuid(node, "ownerId") ?: return emptyList()
        val document = uuid(node, "documentId") ?: return emptyList()
        return listOf(
            AccountNotice(
                derived("document_read", document),
                AccountKeys.DOCUMENT_READ,
                owner,
                mapOf(
                    "documentId" to document.toString(),
                ),
            ),
        )
    }

    /**
     * The client and the accountant are told. A grant to a firm (`granteeKind firm`, AX04, AF57) is the firm's: the member
     * the event names is not its holder, so nobody is told in their own inbox on the firm's side.
     */
    private fun granted(node: JsonNode): List<AccountNotice> {
        val grant = Grant.of(node) ?: return emptyList()
        return listOfNotNull(
            AccountNotice(grant.eventId, AccountKeys.GRANTED, grant.client, grant.refs),
            AccountNotice(grant.eventId, AccountKeys.GRANTED_DELEGATE, grant.accountant, grant.refs).takeUnless { firmGrant(node) },
        )
    }

    /**
     * Told: the side that did not end the grant; both when nobody did (expiry) or when it was somebody else. A firm's grant
     * tells the client only (see [granted]).
     */
    private fun revoked(node: JsonNode): List<AccountNotice> {
        val grant = Grant.of(node) ?: return emptyList()
        val by = uuid(node, "revokedBy")
        val toClient = AccountNotice(grant.eventId, AccountKeys.REVOKED, grant.client, grant.refs)
        val toAccountant = AccountNotice(grant.eventId, AccountKeys.REVOKED_DELEGATE, grant.accountant, grant.refs)
        val told =
            when (by) {
                grant.client -> listOf(toAccountant)
                grant.accountant -> listOf(toClient)
                else -> listOf(toClient, toAccountant)
            }
        return if (firmGrant(node)) told.filter { it.key == AccountKeys.REVOKED } else told
    }

    private fun firmGrant(node: JsonNode): Boolean = node.path("granteeKind").asText() == FIRM

    /** The ids a grant event carries; null when one is missing or not an id. */
    private data class Grant(
        val eventId: UUID,
        val client: UUID,
        val accountant: UUID,
        val refs: Map<String, String>,
    ) {
        companion object {
            fun of(node: JsonNode): Grant? {
                val grantId = uuid(node, "grantId") ?: return null
                val client = uuid(node, "clientUserId") ?: return null
                val accountant = uuid(node, "accountantUserId") ?: return null
                val event = uuid(node, "eventId") ?: derived("grant", grantId)
                return Grant(event, client, accountant, mapOf("grantId" to grantId.toString()))
            }
        }
    }

    private companion object {
        const val FIRM = "firm"
        const val IMPORTED = "import"

        fun uuid(
            node: JsonNode,
            field: String,
        ): UUID? =
            node
                .path(field)
                .takeIf { it.isTextual }
                ?.asText()
                ?.let { runCatching { UUID.fromString(it) }.getOrNull() }

        fun derived(
            what: String,
            id: UUID,
        ): UUID = UUID.nameUUIDFromBytes("account-notice:$what:$id".toByteArray())
    }
}
