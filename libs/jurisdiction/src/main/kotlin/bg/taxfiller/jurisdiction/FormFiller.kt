package bg.taxfiller.jurisdiction

import java.math.BigDecimal

/**
 * One row of the official return, filled: its stable [code] from the pack's form model, the label, the amount in the
 * pack's currency (null for a row that holds [text] instead, such as a checkbox or a name) and the refs it came from.
 */
data class FilledRow(
    val code: String,
    val label: LocalText,
    val value: BigDecimal?,
    val text: String? = null,
    val refs: List<String>,
)

/** A document attached to the return besides its own sections, by id and title (for example a declaration). */
data class AttachedDocument(
    val id: String,
    val title: LocalText,
)

/**
 * The return as the form filler made it: the form's id in the pack ([formId]), every row, the [sections] that belong to
 * the return (appendices or schedules with at least one value), the attached documents and the `verify` keys of
 * provisional sections.
 */
data class FilledForm(
    val formId: String,
    val rows: List<FilledRow>,
    val sections: List<String>,
    val attachments: List<AttachedDocument>,
    val verify: List<String>,
)

/**
 * Fills the official return of a country from a computation, following the pack's form model (`form.yaml`, or
 * `formfields.yaml` for official fillable PDFs). Reads, never changes, the computation.
 */
interface FormFiller {
    /** The filled return of [computation]; [details] are the person's details by the keys of the pack's details schema. */
    fun fill(
        pack: JurisdictionPack,
        computation: Computation,
        details: Map<String, Any?>,
    ): FilledForm
}
