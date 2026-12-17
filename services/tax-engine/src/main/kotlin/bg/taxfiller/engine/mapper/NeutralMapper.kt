package bg.taxfiller.engine.mapper

import bg.taxfiller.engine.model.Issue
import bg.taxfiller.engine.model.Missing
import bg.taxfiller.engine.model.MissingKind
import bg.taxfiller.engine.model.Severity
import bg.taxfiller.jurisdiction.ComputationIssue
import bg.taxfiller.jurisdiction.MissingItem

/**
 * The country-neutral results of an adapter (libs/jurisdiction) in the engine's response shapes. Texts pass as they
 * are: the contract's `LocalText` is the same language map (CY19), in the pack's languages.
 */
object NeutralMapper {
    fun issue(issue: ComputationIssue): Issue = Issue(Severity.valueOf(issue.severity.name), issue.code, issue.refs, issue.text)

    fun missing(item: MissingItem): Missing = Missing(MissingKind.valueOf(item.kind.name), item.key, item.reason, item.refs)
}
