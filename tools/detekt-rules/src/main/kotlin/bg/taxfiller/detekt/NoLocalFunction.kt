package bg.taxfiller.detekt

import io.gitlab.arturbosch.detekt.api.CodeSmell
import io.gitlab.arturbosch.detekt.api.Config
import io.gitlab.arturbosch.detekt.api.Debt
import io.gitlab.arturbosch.detekt.api.Entity
import io.gitlab.arturbosch.detekt.api.Issue
import io.gitlab.arturbosch.detekt.api.Rule
import io.gitlab.arturbosch.detekt.api.Severity
import org.jetbrains.kotlin.psi.KtNamedFunction

/** Code guideline 2: no function is declared inside another function body; lambdas stay allowed. */
class NoLocalFunction(config: Config = Config.empty) : Rule(config) {
    override val issue =
        Issue(
            id = "NoLocalFunction",
            severity = Severity.Maintainability,
            description = "A function is declared inside another function. Extract it to the class or file level.",
            debt = Debt.TWENTY_MINS,
        )

    override fun visitNamedFunction(function: KtNamedFunction) {
        super.visitNamedFunction(function)
        if (function.isLocal && function.name != null) {
            report(CodeSmell(issue, Entity.atName(function), "Local function '${function.name}' is not allowed."))
        }
    }
}
