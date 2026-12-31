package bg.taxfiller.practice.service

import bg.taxfiller.practice.model.Authorities
import bg.taxfiller.practice.model.FeatureFlags
import bg.taxfiller.practice.model.FieldProblem
import bg.taxfiller.practice.model.FirmDetailsIncompleteException
import bg.taxfiller.practice.model.FirmLegalDetails
import bg.taxfiller.practice.model.PoaApprovalView
import bg.taxfiller.practice.model.PoaFacts
import bg.taxfiller.practice.model.PoaKind
import bg.taxfiller.practice.model.PoaText
import bg.taxfiller.practice.model.RecordTables
import bg.taxfiller.practice.model.StoredRecord
import bg.taxfiller.practice.model.ValidationFailedException
import bg.taxfiller.practice.model.sha256Hex
import bg.taxfiller.practice.repository.LegalDetailsStore
import bg.taxfiller.practice.repository.PoaAcceptances
import bg.taxfiller.practice.repository.PoaApprovals
import com.fasterxml.jackson.databind.JsonNode
import java.time.Instant

/** The fields of a power of attorney its text is made from: once the client approved it they do not change. */
object PoaContent {
    val FIELDS = listOf("clientId", "entityId", "scope", "holderKind", "holderId", "holderName", "expiresOn", "capabilities")

    /** SHA-256 over [FIELDS] of [data], to tell whether a power still says what was approved. */
    fun hash(data: JsonNode): String = sha256Hex(FIELDS.joinToString("\n") { value(data, it) })

    fun value(
        data: JsonNode,
        field: String,
    ): String {
        val node = data.path(field)
        if (node.isArray) return node.map { it.asText() }.sorted().joinToString(",")
        return if (node.isMissingNode || node.isNull) "" else node.asText()
    }
}

/** The text of a power of attorney now, or why it cannot be written yet: fields of the record, or the firm's details. */
data class PoaDraftText(
    val text: PoaText?,
    val missingInPoa: List<String>,
    val missingInFirm: List<String>,
)

/** The approval that counts for a power of attorney now, with the text it covered (null for one from before the full text). */
data class PoaApproved(
    val view: PoaApprovalView,
    val text: PoaText?,
)

/**
 * The full text of powers of attorney and their approvals (V45): writes the text from the record, its entity and the
 * firm's legal details, says what is missing, and finds the approval that counts. Call in a transaction bound to the firm.
 */
class PoaTexts(
    private val store: RecordStore,
    private val details: LegalDetailsStore,
    private val approvals: PoaApprovals,
    private val acceptances: PoaAcceptances,
    private val flags: FeatureFlags,
) {
    fun draft(poa: StoredRecord): PoaDraftText {
        val firm = details.find(poa.firmId)
        val inPoa = missing(poa)
        val entity = uuidIn(poa.data, ENTITY_ID)?.let { store.reader.find(RecordTables.ENTITY, poa.firmId, it) }?.let(store.rows::toModel)
        val inFirm = firm.missing()
        if (inPoa.isNotEmpty() || inFirm.isNotEmpty() || entity == null) return PoaDraftText(null, inPoa, inFirm)
        return PoaDraftText(PoaTextRenderer.render(facts(poa, entity, firm)), emptyList(), emptyList())
    }

    /**
     * With `portal.journey` on, a power goes to the client only when its full text can be shown: 400 `required` on what
     * the record lacks, 409 `firm_details_incomplete` when the firm's legal details do. Off, nothing is shown online.
     */
    fun requireReady(poa: StoredRecord) {
        if (!flags.enabled(FeatureFlags.JOURNEY, poa.firmId.toString(), emptySet())) return
        val draft = draft(poa)
        if (draft.missingInPoa.isNotEmpty()) throw ValidationFailedException(draft.missingInPoa.map { FieldProblem(it, "required") })
        if (draft.missingInFirm.isNotEmpty()) throw FirmDetailsIncompleteException(draft.missingInFirm)
    }

    /** The last approval given since the power was last prepared, of the full text or from before it (AF59), or null. */
    fun approvalOf(poa: StoredRecord): PoaApproved? {
        val since = instantIn(poa, PoaKind.PREPARED_AT)
        val given = approvals.latest(poa.id)?.takeIf { since == null || !it.approvedAt.isBefore(since) }
        if (given != null) {
            val current = given.factsHash == PoaContent.hash(poa.data)
            return PoaApproved(
                PoaApprovalView(given.signerName, given.approvedAt, true, given.text.version, given.contentHash, current),
                given.text,
            )
        }
        val old = acceptances.of(poa.id)?.takeIf { since == null || !it.acceptedAt.isBefore(since) } ?: return null
        return PoaApproved(PoaApprovalView(old.signerName, old.acceptedAt, false, null, null, false), null)
    }

    /** Whether the client ever approved this power, also before it was withdrawn and prepared again: then it is kept. */
    fun everApproved(poa: StoredRecord): Boolean = approvals.latest(poa.id) != null || acceptances.of(poa.id) != null

    private fun missing(poa: StoredRecord): List<String> =
        listOfNotNull(
            CAPABILITIES.takeIf { poa.data.path(CAPABILITIES).isEmpty },
            HOLDER_NAME.takeIf {
                poa.data.path(HOLDER_KIND).asText() == Authorities.HOLDER_MEMBER &&
                    poa.data
                        .path(HOLDER_NAME)
                        .asText("")
                        .isBlank()
            },
        )

    private fun facts(
        poa: StoredRecord,
        entity: StoredRecord,
        firm: FirmLegalDetails,
    ): PoaFacts =
        PoaFacts(
            principalName = entity.data.path("name").asText(),
            principalKind = entity.data.path("entityKind").asText(),
            principalRegisterId = entity.data.path("registerId").asText(null),
            firm = firm,
            holderName =
                poa.data
                    .path(HOLDER_NAME)
                    .asText(null)
                    ?.takeIf { poa.data.path(HOLDER_KIND).asText() == Authorities.HOLDER_MEMBER },
            scope = poa.data.path(SCOPE).asText(),
            capabilities = poa.data.path(CAPABILITIES).map { it.asText() },
            expiresOn = dateIn(poa.data, PoaKind.EXPIRES_ON),
        )

    companion object {
        const val ENTITY_ID = "entityId"
        const val SCOPE = "scope"
        const val HOLDER_KIND = "holderKind"
        const val HOLDER_NAME = "holderName"
        const val CAPABILITIES = "capabilities"

        /** A server-set time in the record's data, or null. */
        fun instantIn(
            poa: StoredRecord,
            field: String,
        ): Instant? =
            poa.data
                .path(field)
                .asText(null)
                ?.let(Instant::parse)
    }
}
