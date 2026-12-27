package bg.taxfiller.accounting.service.books

import bg.taxfiller.accounting.model.Caller
import bg.taxfiller.accounting.model.ValidationFailedException
import bg.taxfiller.accounting.model.books.BookHome
import bg.taxfiller.accounting.model.books.EffectiveRule
import bg.taxfiller.accounting.model.books.PostingRules
import bg.taxfiller.accounting.model.books.RuleOverride
import bg.taxfiller.accounting.repository.books.RuleOverrideStore
import bg.taxfiller.accounting.service.FieldErrors
import bg.taxfiller.accounting.service.RecordSupport
import bg.taxfiller.records.RecordChangedException
import bg.taxfiller.web.NotFoundException
import java.util.UUID

/** What a company wants of one rule: [version] is what the caller read (0: nobody changed the rule yet). */
data class RuleChange(
    val version: Int,
    val enabled: Boolean,
    val accounts: Map<String, String>,
)

/** The posting rules as they hold for each company: the module's own, with the company's accounts in place of the usual ones. */
class PostingRuleService(
    val rules: PostingRules,
    private val overrides: RuleOverrideStore,
    private val chart: ChartOfAccounts,
    private val homes: BookHomes,
    private val support: RecordSupport,
) {
    fun list(
        caller: Caller,
        entityId: UUID,
    ): List<EffectiveRule> = support.transactions.inFirm(caller.firmId) { of(homes.forReading(caller, entityId)) }

    /** Every rule for [home]'s company, in the caller's transaction. */
    fun of(home: BookHome): List<EffectiveRule> {
        val own = overrides.ofEntity(home.firmId, home.entityId).associateBy { it.rule }
        return rules.rules.map { EffectiveRule(it, own[it.key]) }
    }

    /** Puts the company's own accounts in rule [key], or switches it off. */
    fun change(
        caller: Caller,
        entityId: UUID,
        key: String,
        change: RuleChange,
    ): EffectiveRule =
        support.transactions.inFirm(caller.firmId) {
            val rule = rules.rule(key) ?: throw NotFoundException()
            val home = homes.forWriting(caller, entityId)
            requireAccounts(home, EffectiveRule(rule, null), change.accounts)
            val now = RuleOverride(key, change.version + 1, change.enabled, change.accounts, support.now(), caller.actorId)
            val current = overrides.ofEntity(home.firmId, home.entityId).firstOrNull { it.rule == key }?.version ?: 0
            if (change.version != current || !overrides.save(home, now)) throw RecordChangedException(current)
            EffectiveRule(rule, now)
        }

    private fun requireAccounts(
        home: BookHome,
        rule: EffectiveRule,
        accounts: Map<String, String>,
    ) {
        val chart = chart.of(home)
        val lines =
            rule.rule.lines
                .filter { it.account != null }
                .map { it.key }
        val errors = FieldErrors()
        accounts.forEach { (line, code) ->
            errors.require(line in lines, "accounts.$line", "unknown_field")
            errors.require(chart.active(code) != null, "accounts.$line", "not_found")
        }
        errors.throwIfAny()
    }

    /** The rule of [source] for [selector], or the one the caller asked for by name; 400 when that is not one of the source. */
    fun choose(
        home: BookHome,
        source: String,
        selector: String?,
        asked: String?,
    ): EffectiveRule {
        val fitting = of(home).filter { it.rule.source == source && it.rule.selector == selector }
        val chosen = if (asked == null) fitting.firstOrNull { !it.rule.optional } else fitting.firstOrNull { it.rule.key == asked }
        return chosen ?: throw ValidationFailedException("rule", "invalid")
    }
}
