package bg.taxfiller.conversation.service

import bg.taxfiller.conversation.entity.MailboxTokenRow
import bg.taxfiller.conversation.model.Caller
import bg.taxfiller.conversation.model.MailboxKind
import bg.taxfiller.conversation.model.RecordView
import bg.taxfiller.conversation.repository.MailboxTokens
import bg.taxfiller.records.StoredAnswer
import com.fasterxml.jackson.databind.ObjectMapper
import java.security.MessageDigest
import java.security.SecureRandom
import java.util.Base64
import java.util.HexFormat

/** A plain record type with the shared behaviour only (threads and messages until slice B adds their rules). */
class PlainRules(
    override val type: String,
) : RecordRules

/**
 * Creating a mailbox: the shared create (rules, history, `Idempotency-Key`) plus its inbound token. The token is 32
 * random bytes (base64url); only its SHA-256 is stored, the stored address is masked, and the creator sees the full
 * inbound address once, in the answer to the create. A retry with the same key answers the masked record: a lost
 * answer means deleting the mailbox and making it again.
 */
class MailboxService(
    core: RecordCore,
    private val commands: RecordCommandService,
    private val tokens: MailboxTokens,
    private val inboundDomain: String,
    private val json: ObjectMapper,
    private val random: SecureRandom = SecureRandom(),
) {
    private val store = core.store
    private val transactions = core.transactions
    private val views = core.views

    fun create(
        caller: Caller,
        command: CreateCommand,
    ): RecordView =
        transactions.inFirm(caller.firmId) {
            val previous = store.idempotency.previous(caller.firmId, command.key, command.requestBody)
            if (previous != null) return@inFirm commands.replay(MailboxKind, caller, previous)
            val created = commands.createIn(MailboxKind, caller, command.data)
            val token = newToken()
            tokens.add(MailboxTokenRow(hashOf(token), caller.firmId, created.id))
            val stored = created.copy(data = created.data.deepCopy().put(MailboxKind.INBOUND_ADDRESS, masked(token)))
            store.writer.update(MailboxKind.table, store.rows.toRow(stored))
            store.idempotency.remember(
                caller.firmId,
                command.key,
                command.requestBody,
                StoredAnswer(
                    CREATED,
                    json.writeValueAsString(
                        mapOf(
                            ID to stored.id,
                        ),
                    ),
                ),
            )
            val shown = stored.copy(data = stored.data.deepCopy().put(MailboxKind.INBOUND_ADDRESS, address(token)))
            views.view(MailboxKind, caller, shown)
        }

    private fun newToken(): String {
        val bytes = ByteArray(TOKEN_BYTES).also { random.nextBytes(it) }
        return Base64.getUrlEncoder().withoutPadding().encodeToString(bytes)
    }

    private fun address(token: String): String = "$PREFIX$token@$inboundDomain"

    private fun masked(token: String): String = "$PREFIX$MASK${token.takeLast(SHOWN)}@$inboundDomain"

    companion object {
        private const val TOKEN_BYTES = 32
        private const val PREFIX = "in+"
        private const val MASK = "****"
        private const val SHOWN = 4
        private const val CREATED = 201
        private const val ID = "id"

        /** The stored form of an inbound token: hex SHA-256. */
        fun hashOf(token: String): String = HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(token.toByteArray()))
    }
}
