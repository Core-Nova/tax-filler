package bg.taxfiller.practice.service

import bg.taxfiller.practice.event.PracticeEventRecorder
import bg.taxfiller.practice.model.Caller
import bg.taxfiller.practice.model.FeatureFlags
import bg.taxfiller.practice.model.FieldProblem
import bg.taxfiller.practice.model.PoaKind
import bg.taxfiller.practice.model.PoaSignCommand
import bg.taxfiller.practice.model.PortalPoa
import bg.taxfiller.practice.model.ProposalContentChangedException
import bg.taxfiller.practice.model.RecordTables
import bg.taxfiller.practice.model.StoredRecord
import bg.taxfiller.practice.model.ValidationFailedException
import bg.taxfiller.practice.repository.PoaAcceptanceRow
import bg.taxfiller.practice.repository.PoaAcceptances
import bg.taxfiller.records.HistoryKind
import bg.taxfiller.records.HistoryLine
import bg.taxfiller.records.RecordRef
import bg.taxfiller.records.TransitionNotAllowedException
import bg.taxfiller.security.authz.Decision
import bg.taxfiller.security.authz.DenyReason
import bg.taxfiller.security.authz.Permission
import bg.taxfiller.security.authz.Subjects
import bg.taxfiller.web.ForbiddenException
import bg.taxfiller.web.NotFoundException
import bg.taxfiller.web.authz.PermissionGuard
import com.fasterxml.jackson.databind.JsonNode
import java.security.MessageDigest
import java.time.LocalDate
import java.util.HexFormat
import java.util.UUID

/**
 * What a client signs when accepting a power of attorney: its SHA-256 (hex) over the fields that give the power (the
 * power itself, its client and entity, scope, holder, capabilities, expiry and the scanned original), not over the
 * dates the firm records afterwards. A firm's edit of any of them changes the hash.
 */
object PoaContent {
    private val FIELDS = listOf("clientId", "entityId", "scope", "holderKind", "holderId", "expiresOn", "documentId")

    fun hash(poa: StoredRecord): String {
        val parts = mutableListOf(poa.id.toString())
        FIELDS.forEach { parts += text(poa.data.path(it)) }
        parts +=
            poa.data
                .path("capabilities")
                .map { it.asText() }
                .joinToString(",")
        val digest = MessageDigest.getInstance("SHA-256").digest(parts.joinToString("\n").toByteArray(Charsets.UTF_8))
        return HexFormat.of().formatHex(digest)
    }

    private fun text(node: JsonNode): String = if (node.isMissingNode || node.isNull) "" else node.asText()
}

/**
 * The client's side of a power of attorney (AF59, flag `portal.journey`; off: 404): the powers of attorney of a client
 * group sent to it (`signing` and later), and the acceptance of one out for signature by a portal contact with `sign`
 * (decided before the handler): the tick, a typed name (2 to 120) and the content hash read (409 `content_changed`). It is
 * recorded like a proposal's acceptance (`poa_acceptance`), moves the power to `signed` (`signedOn` today, a history line
 * by the contact) and publishes `practice.poa.signed.v1`. A second acceptance of a power this way signed answers the
 * same. Whether an NRA power of attorney needs a notary or a KEP is `[verify]`: the firm registers it as before.
 */
class PortalPoaService(
    private val core: RecordCore,
    private val acceptances: PoaAcceptances,
    private val events: PracticeEventRecorder,
    private val flags: FeatureFlags,
    private val guard: PermissionGuard,
) {
    private val store = core.store

    fun list(
        caller: Caller,
        clientId: UUID,
    ): List<PortalPoa> =
        core.transactions.inFirm(caller.firmId) {
            requireOn(caller)
            requireReadable(caller, clientId)
            store.reader
                .byClients(PoaKind.table, caller.firmId, listOf(clientId))
                .map(store.rows::toModel)
                .filter { it.status in VISIBLE }
                .sortedByDescending { it.createdAt }
                .map(::portalView)
        }

    fun sign(
        caller: Caller,
        id: UUID,
        command: PoaSignCommand,
    ): PortalPoa =
        core.transactions.inFirm(caller.firmId) {
            requireOn(caller)
            val current =
                store.reader
                    .findForUpdate(PoaKind.table, caller.firmId, id)
                    ?.let(store.rows::toModel)
                    ?.takeIf { it.status in VISIBLE } ?: throw NotFoundException()
            if (current.status != PoaKind.SIGNING && acceptances.of(id) != null) return@inFirm portalView(current)
            core.views.requireMovable(PoaKind, current)
            if (current.status != PoaKind.SIGNING) throw TransitionNotAllowedException(current.status, PoaKind.SIGNED)
            val now = core.clock.instant()
            acceptances.add(acceptance(caller, current, command, now))
            val data = current.data.deepCopy().put(PoaKind.SIGNED_ON, LocalDate.ofInstant(now, core.clock.zone).toString())
            val updated = current.copy(version = current.version + 1, status = PoaKind.SIGNED, data = data, updatedAt = now)
            store.writer.update(PoaKind.table, store.rows.toRow(updated))
            val line = HistoryLine(now, caller.actorId, HistoryKind.TRANSITION, from = current.status, to = PoaKind.SIGNED)
            store.activity.add(RecordRef(caller.firmId, PoaKind.type, id), line)
            events.poaSigned(caller.firmId, caller.actorId, id, current.clientId)
            portalView(updated)
        }

    private fun acceptance(
        caller: Caller,
        poa: StoredRecord,
        command: PoaSignCommand,
        now: java.time.Instant,
    ): PoaAcceptanceRow {
        val name = command.signerName?.trim().orEmpty()
        val problems = mutableListOf<FieldProblem>()
        if (command.consent != true) problems += FieldProblem(CONSENT, "required")
        if (name.length !in NAME_LENGTH) problems += FieldProblem(SIGNER_NAME, "invalid")
        val hash = command.contentHash.orEmpty()
        if (hash.isEmpty()) problems += FieldProblem(CONTENT_HASH, "required")
        if (command.ipHash != null && !HEX64.matches(command.ipHash)) problems += FieldProblem(IP_HASH, "invalid")
        if (problems.isNotEmpty()) throw ValidationFailedException(problems)
        if (hash != PoaContent.hash(poa)) throw ProposalContentChangedException()
        return PoaAcceptanceRow(caller.firmId, poa.id, caller.sub, name, hash, command.ipHash, now)
    }

    private fun portalView(poa: StoredRecord): PortalPoa {
        val accepted = acceptances.of(poa.id)
        val data = poa.data
        return PortalPoa(
            id = poa.id,
            clientId = poa.clientId,
            entityId = uuidIn(data, ENTITY_ID),
            scope = data.path(SCOPE).asText(),
            holderKind = data.path(HOLDER_KIND).asText(FIRM),
            status = poa.status,
            documentId = uuidIn(data, DOCUMENT_ID),
            contentHash = PoaContent.hash(poa),
            signerName = accepted?.signerName,
            acceptedAt = accepted?.acceptedAt,
        )
    }

    /** The list names its client group in the query, so `portal.read` on it is decided here: hidden or unknown is 404. */
    private fun requireReadable(
        caller: Caller,
        clientId: UUID,
    ) {
        store.reader.find(RecordTables.CLIENT_GROUP, caller.firmId, clientId) ?: throw NotFoundException()
        val resource = ClientReferences.resourceOf(caller.firmId, clientId)
        val decision = guard.decide(Subjects.of(caller.principal), listOf(Permission.PORTAL_READ), resource)
        if (decision !is Decision.Deny) return
        if (decision.reason == DenyReason.NOT_FOUND) throw NotFoundException()
        throw ForbiddenException(decision.reason.code)
    }

    private fun requireOn(caller: Caller) {
        if (!flags.enabled(FeatureFlags.JOURNEY, caller.firmId.toString(), emptySet())) throw NotFoundException()
    }

    private companion object {
        val VISIBLE = setOf(PoaKind.SIGNING, PoaKind.SIGNED, PoaKind.ACTIVE, PoaKind.RENEWING)
        val HEX64 = Regex("^[0-9a-f]{64}$")
        val NAME_LENGTH = 2..120
        const val CONSENT = "consent"
        const val SIGNER_NAME = "signerName"
        const val CONTENT_HASH = "contentHash"
        const val IP_HASH = "ipHash"
        const val ENTITY_ID = "entityId"
        const val SCOPE = "scope"
        const val HOLDER_KIND = "holderKind"
        const val DOCUMENT_ID = "documentId"
        const val FIRM = "firm"
    }
}
