package bg.taxfiller.jurisdictions.bg

import bg.taxfiller.jurisdiction.AttachedDocument
import bg.taxfiller.jurisdiction.Computation
import bg.taxfiller.jurisdiction.FilledForm
import bg.taxfiller.jurisdiction.FilledRow
import bg.taxfiller.jurisdiction.FormFiller
import bg.taxfiller.jurisdiction.JurisdictionPack
import bg.taxfiller.jurisdictions.bg.model.Computation as BgComputation

/**
 * Form 2001 (the annual return of чл. 50 ЗДДФЛ) as the neutral [FilledForm]. The Bulgarian calculator already fills
 * the rows from the pack's `form.yaml` ([bg.taxfiller.jurisdictions.bg.form.FormBuilder]), so this reads them from the
 * computation's document: rows, the appendices of Part III, the attachments of rows 14 to 16 and the `verify` keys.
 * The PDF itself stays in submission-service until CY15.
 */
class BgFormFiller : FormFiller {
    override fun fill(
        pack: JurisdictionPack,
        computation: Computation,
        details: Map<String, Any?>,
    ): FilledForm {
        val bg =
            computation.document as? BgComputation
                ?: throw IllegalArgumentException("not a computation of the Bulgarian adapter")
        return FilledForm(
            formId = FORM_ID,
            rows = bg.formRows.map { FilledRow(it.code, it.label.toLocal(), it.value, refs = it.refs) },
            sections = bg.appendices,
            attachments = bg.attachments.map { AttachedDocument(it.id, it.title.toLocal()) },
            verify = bg.verify,
        )
    }

    /** The form's id. */
    companion object {
        /** The annual return of individuals, образец 2001. */
        const val FORM_ID = "2001"
    }
}
