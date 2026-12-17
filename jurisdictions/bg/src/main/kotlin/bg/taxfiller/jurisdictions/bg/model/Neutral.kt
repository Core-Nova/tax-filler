package bg.taxfiller.jurisdictions.bg.model

import bg.taxfiller.jurisdiction.ComputationIssue
import bg.taxfiller.jurisdiction.ExplanationStep
import bg.taxfiller.jurisdiction.IssueSeverity
import bg.taxfiller.jurisdiction.JurisdictionPack
import bg.taxfiller.jurisdiction.MissingItem
import bg.taxfiller.jurisdiction.TaxSummary
import bg.taxfiller.jurisdictions.bg.form.ComputationTree
import bg.taxfiller.jurisdiction.Computation as NeutralComputation
import bg.taxfiller.jurisdiction.MissingKind as NeutralMissingKind

/**
 * The Bulgarian computation in the country-neutral terms of libs/jurisdiction. The full Bulgarian [Computation] travels
 * unchanged as the `document` (the engine serialises it as the response body); the rest is what a core service may read.
 */
object Neutral {
    /** [computation] of [pack] as a neutral computation; the summary is the taxable base, the tax due and the result. */
    fun computation(
        pack: JurisdictionPack,
        computation: Computation,
    ): NeutralComputation =
        NeutralComputation(
            jurisdiction = pack.header.key,
            packVersion = computation.packVersion,
            packChecksum = computation.packChecksum,
            currency = pack.header.currency,
            summary = TaxSummary(computation.taxableBase, computation.tax.due, computation.tax.result),
            tree = ComputationTree.of(computation),
            steps = computation.steps.map(::step),
            issues = computation.issues.map(::issue),
            verify = computation.verify,
            document = computation,
        )

    /** One missing entry. */
    fun missing(missing: Missing): MissingItem =
        MissingItem(NeutralMissingKind.valueOf(missing.kind.name), missing.key, missing.reason.toLocal(), missing.refs)

    private fun step(step: Step): ExplanationStep =
        ExplanationStep(step.id, step.label.toLocal(), step.value, step.article, step.inputs, step.refs)

    private fun issue(issue: Issue): ComputationIssue =
        ComputationIssue(IssueSeverity.valueOf(issue.severity.name), issue.code, issue.refs, issue.text.toLocal())
}
