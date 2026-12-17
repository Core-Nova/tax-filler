package bg.taxfiller.engine.mapper

import bg.taxfiller.engine.Text
import bg.taxfiller.engine.model.Issue
import bg.taxfiller.engine.model.Missing
import bg.taxfiller.engine.model.MissingKind
import bg.taxfiller.engine.model.Severity
import bg.taxfiller.jurisdiction.ComputationIssue
import bg.taxfiller.jurisdiction.LocalText
import bg.taxfiller.jurisdiction.MissingItem

/**
 * The country-neutral results of an adapter (libs/jurisdiction) in the engine's response shapes. Texts keep the
 * `{bg, en}` shape of the questions contract until LocalText becomes a language map there (CY19).
 */
object NeutralMapper {
    fun text(text: LocalText): Text = Text(text.inLanguage(BG), text.inLanguage(EN))

    fun issue(issue: ComputationIssue): Issue = Issue(Severity.valueOf(issue.severity.name), issue.code, issue.refs, text(issue.text))

    fun missing(item: MissingItem): Missing = Missing(MissingKind.valueOf(item.kind.name), item.key, text(item.reason), item.refs)

    private const val BG = "bg"
    private const val EN = "en"
}
