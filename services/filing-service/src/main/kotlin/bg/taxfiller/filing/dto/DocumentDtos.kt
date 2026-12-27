package bg.taxfiller.filing.dto

import com.fasterxml.jackson.annotation.JsonInclude
import com.fasterxml.jackson.databind.JsonNode
import java.time.Instant
import java.util.UUID

data class ConfirmRequest(
    val fields: Map<String, Any?> = emptyMap(),
)

data class ManualRequest(
    val docType: String?,
    val fields: Map<String, Any?> = emptyMap(),
)

/** TX21: the type to put a document under: the tile it was added to ("keep it here") or another ("move it"). */
data class PlacementRequest(
    val docType: String? = null,
)

@JsonInclude(JsonInclude.Include.NON_NULL)
data class PlacementResponse(
    val documentId: UUID,
    val docType: String,
    val readType: String?,
)

@JsonInclude(JsonInclude.Include.NON_NULL)
data class ProposalField(
    val key: String,
    val label: JsonNode,
    val type: String,
    val required: Boolean,
    val value: Any?,
    val confidence: Double,
    val page: Int?,
    val bbox: JsonNode?,
    val checks: JsonNode?,
)

@JsonInclude(JsonInclude.Include.NON_NULL)
data class ProposalResponse(
    val documentId: UUID,
    val status: String,
    val docType: String?,
    val reason: String?,
    val receivedAt: Instant,
    val fields: List<ProposalField>,
    val warnings: JsonNode,
)

data class StoredValue(
    val key: String,
    val value: Any?,
)

data class ItemsResponse(
    val case: CaseResponse,
    val documentId: UUID,
    val docType: String,
    val source: String,
    val items: List<StoredValue>,
)

/** One document's contribution to the case: where its values came from and how far it is. */
@JsonInclude(JsonInclude.Include.NON_NULL)
data class CaseDocument(
    val documentId: UUID,
    val docType: String?,
    /** `SCANNED` (read from an upload) or `TYPED` (entered by hand). */
    val source: String,
    /** `proposed` (waiting for the user), `confirmed`, or `failed` (could not be read). */
    val status: String,
    val warnings: JsonNode,
    /** When this entry last changed. */
    val at: Instant,
    /** A short name for the document ("Acme Ltd") from the type's `labelField`, when it is stored and filled in. */
    val label: String? = null,
    /** TX21: the type the person put the document under; absent until they decided. */
    val placedType: String? = null,
    /** TX21: true when the pack has no such type, so nothing of the document can enter the return; else absent. */
    val outsideReturn: Boolean? = null,
)

data class CaseDocumentsResponse(
    val documents: List<CaseDocument>,
)

/** K19: the documents (one per imported trade) whose pending proposals are confirmed with the values they hold. */
data class ConfirmManyRequest(
    val documentIds: List<UUID>? = null,
)

data class RefusedDocument(
    val documentId: UUID,
    val code: String,
    @field:JsonInclude(JsonInclude.Include.NON_NULL) val field: String?,
)

data class ConfirmManyResponse(
    val case: CaseResponse,
    val confirmed: List<UUID>,
    val alreadyConfirmed: List<UUID>,
    val waiting: List<UUID>,
    val refused: List<RefusedDocument>,
)
