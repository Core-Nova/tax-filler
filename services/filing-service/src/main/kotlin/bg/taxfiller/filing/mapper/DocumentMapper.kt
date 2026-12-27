package bg.taxfiller.filing.mapper

import bg.taxfiller.filing.dto.CaseResponse
import bg.taxfiller.filing.dto.ConfirmManyResponse
import bg.taxfiller.filing.dto.ItemsResponse
import bg.taxfiller.filing.dto.PlacementResponse
import bg.taxfiller.filing.dto.ProposalField
import bg.taxfiller.filing.dto.ProposalResponse
import bg.taxfiller.filing.dto.RefusedDocument
import bg.taxfiller.filing.dto.StoredValue
import bg.taxfiller.filing.model.BulkConfirmation
import bg.taxfiller.filing.model.DocumentPlacement
import bg.taxfiller.filing.model.ProposalView
import bg.taxfiller.filing.model.StoredEntry
import bg.taxfiller.jurisdiction.LocalText
import com.fasterxml.jackson.databind.JsonNode
import com.fasterxml.jackson.databind.ObjectMapper

/** Proposals and stored document values to their wire shapes. */
object DocumentMapper {
    /** Builds the label and value nodes of a proposal (plain JSON trees: no module or date type is involved). */
    private val JSON = ObjectMapper()

    fun toResponse(entry: StoredEntry) =
        ItemsResponse(
            CaseResponse.of(entry.case),
            entry.document.documentId,
            entry.document.docType,
            entry.document.source,
            entry.document.values.map { StoredValue(it.key, it.value) },
        )

    fun toResponse(placement: DocumentPlacement) = PlacementResponse(placement.documentId, placement.docType, placement.readType)

    fun toResponse(bulk: BulkConfirmation) =
        ConfirmManyResponse(
            CaseResponse.of(bulk.case),
            bulk.confirmed,
            bulk.alreadyConfirmed,
            bulk.waiting,
            bulk.refused.map { RefusedDocument(it.documentId, it.code, it.field) },
        )

    fun toResponse(view: ProposalView): ProposalResponse {
        val p = view.proposal
        return ProposalResponse(p.documentId, p.status, p.docType, p.reason, p.receivedAt, fields(view), p.warnings)
    }

    /** The scanner's fields with their labels; fields the scanner did not find are listed empty so they can be typed. */
    private fun fields(view: ProposalView): List<ProposalField> {
        val p = view.proposal
        val found = p.fields.associateBy { it["key"].asText() }
        val defs =
            view.fieldDefinitions
                ?.get("fields")
                ?.toList()
                .orEmpty()
        val known =
            defs.map { d ->
                val key = d["key"].asText()
                val f = found[key]
                field(key, d["label"], d["type"].asText(), d["required"]?.asBoolean() == true, f)
            }
        val knownKeys = defs.map { it["key"].asText() }.toSet()
        val extra =
            p.fields.filter { it["key"].asText() !in knownKeys }.map {
                val key = it["key"].asText()
                // a field the pack does not describe: its key as the label, a LocalText in the fallback language (CY19)
                field(key, JSON.valueToTree(mapOf(LocalText.DEFAULT_FALLBACK to key)), it["type"]?.asText() ?: "text", false, it)
            }
        return known + extra
    }

    private fun field(
        key: String,
        label: JsonNode,
        type: String,
        required: Boolean,
        f: JsonNode?,
    ) = ProposalField(
        key = key,
        label = label,
        type = type,
        required = required,
        value = f?.get("value")?.takeIf { !it.isNull }?.let { JSON.treeToValue(it, Any::class.java) },
        confidence = f?.get("confidence")?.takeIf { it.isNumber }?.asDouble() ?: 0.0,
        page = f?.get("page")?.takeIf { it.isNumber }?.asInt(),
        bbox = f?.get("bbox")?.takeIf { !it.isNull },
        checks = f?.get("checks")?.takeIf { !it.isNull },
    )
}
