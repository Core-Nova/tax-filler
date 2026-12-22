package bg.taxfiller.work.model

import com.fasterxml.jackson.databind.JsonNode
import com.fasterxml.jackson.databind.node.ArrayNode
import com.fasterxml.jackson.databind.node.JsonNodeFactory
import com.fasterxml.jackson.databind.node.ObjectNode
import java.time.LocalDate
import java.util.UUID

/**
 * One document of filing-service's required list for a case (`GET /v1/cases/{id}/documents/required`, tax-engine's
 * `RequiredDocument`): its rule-pack type, whether it is required and how many, and the pack's texts and day.
 */
data class RequiredLine(
    val docType: String,
    val required: Boolean,
    val count: Int?,
    val title: Map<String, String>,
    val why: Map<String, String>?,
    val where: Map<String, String>?,
    val availableFrom: LocalDate?,
    val portalKind: String?,
)

/** filing's required list of a firm client's case, read with work-service's own token (AF58). */
fun interface RequiredDocumentsSource {
    /** Throws [RequiredDocumentsUnavailableException] when filing (or identity, for the token) does not answer. */
    fun required(caseId: UUID): List<RequiredLine>
}

/** The required list could not be read now; [reason] is a short code (never a token or an answer body). */
class RequiredDocumentsUnavailableException(
    val reason: String,
    cause: Throwable? = null,
) : RuntimeException("required documents unavailable: $reason", cause)

/** One line the sync changed: its id, its state before (null for a new line) and after. */
data class LineChange(
    val itemId: UUID,
    val from: String?,
    val to: String,
)

/** The lines after a sync and what changed. */
data class PlannedLines(
    val items: ArrayNode,
    val changes: List<LineChange>,
)

/**
 * The return's sync (AF58) as a pure step: the request's lines against filing's required list, keyed by document type
 * and copy (`count` documents of a type are copies 1..count). A new required pair is a `needed` line (or
 * `not_available_yet` when the pack's day is after [today]); a pair no longer required is `withdrawn` (a file sent stays
 * on it); a pair required again is `needed` again, or `sent` when its file is still there. The texts of a pack line follow
 * the pack. Lines the firm added (no `rules` source) are never touched.
 */
object ReturnLinePlan {
    private const val MAX_TITLE = 200

    fun plan(
        current: JsonNode,
        required: List<RequiredLine>,
        today: LocalDate,
        newId: () -> UUID = UUID::randomUUID,
    ): PlannedLines {
        val wanted =
            required
                .filter { it.required }
                .flatMap { doc -> (1..maxOf(doc.count ?: 1, 1)).map { key(doc.docType, it) to (doc to it) } }
                .toMap()
        val items = JsonNodeFactory.instance.arrayNode()
        val changes = mutableListOf<LineChange>()
        val seen = mutableSetOf<String>()
        current.filterIsInstance<ObjectNode>().forEach { stored ->
            val item = stored.deepCopy()
            val ours = item.path(RequestLineFields.SOURCE).asText("") == RequestLineFields.SOURCE_RULES
            if (ours) {
                val key = key(item.path(RequestLineFields.DOC_TYPE).asText(), item.path(RequestLineFields.COPY).asInt(1))
                seen += key
                refresh(item, wanted[key], today)?.let { changes += it }
            }
            items.add(item)
        }
        wanted.filterKeys { it !in seen }.values.forEach { (doc, copy) ->
            val item = newLine(doc, copy, today, newId())
            changes += LineChange(UUID.fromString(item.path(RequestLineFields.ID).asText()), null, LineState.of(item))
            items.add(item)
        }
        return PlannedLines(items, changes)
    }

    /** Brings a pack line in step with [wanted] (null: no longer required); the change of state, or null. */
    private fun refresh(
        item: ObjectNode,
        wanted: Pair<RequiredLine, Int>?,
        today: LocalDate,
    ): LineChange? {
        val from = LineState.of(item)
        val id = UUID.fromString(item.path(RequestLineFields.ID).asText())
        if (wanted == null) {
            if (from == LineState.WITHDRAWN) return null
            item.put(RequestLineFields.STATE, LineState.WITHDRAWN)
            item.put(RequestLineFields.RECEIVED, false)
            return LineChange(id, from, LineState.WITHDRAWN)
        }
        val (doc, copy) = wanted
        texts(item, doc, copy, keepDay = from == LineState.NOT_AVAILABLE_YET)
        if (from != LineState.WITHDRAWN) return null
        val to =
            when {
                item.hasNonNull(RequestLineFields.DOCUMENT_ID) -> LineState.SENT
                later(doc.availableFrom, today) -> LineState.NOT_AVAILABLE_YET
                else -> LineState.NEEDED
            }
        item.put(RequestLineFields.STATE, to)
        item.put(RequestLineFields.RECEIVED, to == LineState.SENT)
        return LineChange(id, from, to)
    }

    private fun newLine(
        doc: RequiredLine,
        copy: Int,
        today: LocalDate,
        id: UUID,
    ): ObjectNode {
        val item = JsonNodeFactory.instance.objectNode()
        item.put(RequestLineFields.ID, id.toString())
        item.put(RequestLineFields.REQUIRED, true)
        item.put(RequestLineFields.RECEIVED, false)
        item.put(RequestLineFields.SOURCE, RequestLineFields.SOURCE_RULES)
        item.put(RequestLineFields.DOC_TYPE, doc.docType)
        item.put(RequestLineFields.COPY, copy)
        texts(item, doc, copy, keepDay = false)
        item.put(RequestLineFields.STATE, if (later(doc.availableFrom, today)) LineState.NOT_AVAILABLE_YET else LineState.NEEDED)
        return item
    }

    /** The pack's title, why, where, portal group and day; [keepDay] keeps the client's own "later" day. */
    private fun texts(
        item: ObjectNode,
        doc: RequiredLine,
        copy: Int,
        keepDay: Boolean,
    ) {
        val base = doc.title["bg"] ?: doc.title["en"] ?: doc.docType
        item.put(RequestLineFields.TITLE, (if (copy > 1) "$base ($copy)" else base).take(MAX_TITLE))
        localText(item, RequestLineFields.WHY, doc.why)
        localText(item, RequestLineFields.WHERE, doc.where)
        if (doc.portalKind != null) item.put(RequestLineFields.PORTAL_KIND, doc.portalKind) else item.remove(RequestLineFields.PORTAL_KIND)
        if (!keepDay) {
            if (doc.availableFrom != null) {
                item.put(RequestLineFields.AVAILABLE_FROM, doc.availableFrom.toString())
            } else {
                item.remove(RequestLineFields.AVAILABLE_FROM)
            }
        }
    }

    private fun localText(
        item: ObjectNode,
        field: String,
        text: Map<String, String>?,
    ) {
        if (text.isNullOrEmpty()) {
            item.remove(field)
            return
        }
        val node = item.putObject(field)
        text.forEach { (language, value) -> node.put(language, value) }
    }

    private fun later(
        day: LocalDate?,
        today: LocalDate,
    ): Boolean = day != null && day.isAfter(today)

    private fun key(
        docType: String,
        copy: Int,
    ) = "$docType#$copy"
}
