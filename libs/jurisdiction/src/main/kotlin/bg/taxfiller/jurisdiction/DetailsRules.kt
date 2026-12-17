package bg.taxfiller.jurisdiction

/**
 * One problem in the person's details: the [field] path (for example `children[1].personalId`) and a stable [code]
 * (for example `invalid_personal_id`). Never carries the value.
 */
data class FieldProblem(
    val field: String,
    val code: String,
)

/**
 * The checks on the person's details that go beyond the field types of the pack's details schema (`details.yaml`):
 * identifier check digits, rules between fields (a count that must match a list), country rules such as which bank
 * accounts may receive a refund. Every problem is reported, so the person sees them all at once.
 */
interface DetailsRules {
    /** The problems of [details] (keys of the details schema), empty when there are none. */
    fun validate(
        pack: JurisdictionPack,
        details: Map<String, Any?>,
    ): List<FieldProblem>
}
