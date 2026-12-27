package bg.taxfiller.accounting.model.books

import bg.taxfiller.accounting.model.BgEn
import bg.taxfiller.accounting.model.RecordView
import com.fasterxml.jackson.annotation.JsonValue
import java.time.Instant
import java.time.LocalDate
import java.util.UUID

/** The side of an account a rule writes on. */
enum class Side(
    @get:JsonValue val key: String,
) {
    DEBIT("debit"),
    CREDIT("credit"),
}

/** One line of a posting rule: the sum of [amounts] on [side] of [account]; without one the record names the account. */
data class RuleLine(
    val key: String,
    val side: Side,
    val amounts: List<String>,
    val account: String? = null,
    val partner: Boolean = false,
)

/** How one kind of record becomes an entry. [selector] tells rules of one source apart; an [optional] one is only used when asked for. */
data class PostingRule(
    val key: String,
    val source: String,
    val selector: String? = null,
    val optional: Boolean = false,
    val verify: Boolean = false,
    val name: BgEn,
    val description: BgEn,
    val lines: List<RuleLine>,
)

/** What the columns of the two VAT ledgers mean in the books, from year [from] on: role -> printed columns. */
data class LedgerRoles(
    val from: Int,
    val sales: Map<String, List<String>>,
    val purchases: Map<String, List<String>>,
) {
    companion object {
        /** Columns that repeat others, and bases that are only noted: known, and not posted. */
        val SILENT = setOf("totals", "noted")
    }
}

/** The posting rules of a country, as the module ships them. */
data class PostingRules(
    val ledgers: List<LedgerRoles>,
    val rules: List<PostingRule>,
) {
    fun rule(key: String): PostingRule? = rules.firstOrNull { it.key == key }

    /** The meaning of the ledger columns in [year], or null when none is known. */
    fun rolesIn(year: Int): LedgerRoles? = ledgers.filter { it.from <= year }.maxByOrNull { it.from }
}

/** A company's own accounts for the lines of a rule (line key -> account number), or its word that the rule is off. */
data class RuleOverride(
    val rule: String,
    val version: Int,
    val enabled: Boolean,
    val accounts: Map<String, String>,
    val updatedAt: Instant,
    val updatedBy: String,
)

/** A rule as it holds for one company. */
data class EffectiveRule(
    val rule: PostingRule,
    val override: RuleOverride?,
) {
    val enabled: Boolean get() = override?.enabled ?: true

    fun accountOf(line: RuleLine): String? = override?.accounts?.get(line.key) ?: line.account
}

/** What a caller asks entries for: records of [source], and accounts they chose for this time (line key -> account). */
data class ProposalRequest(
    val entityId: UUID,
    val source: String,
    /** VAT entries, a payroll month, bank movements or assets. */
    val refs: List<UUID> = emptyList(),
    /** Instead of [refs]: every ready entry of this VAT month. */
    val vatPeriodId: UUID? = null,
    /** `YYYY-MM`, for depreciation. */
    val month: String? = null,
    /** For the result of a year. */
    val year: Int? = null,
    /** A rule other than the usual one of the source. */
    val rule: String? = null,
    val accounts: Map<String, UUID> = emptyMap(),
    /** The day of the entry when it is not the record's own. */
    val entryDate: LocalDate? = null,
)

/** A record no draft was made of, and why (a code of `texts.yaml`). */
data class SkippedRecord(
    val ref: String,
    val reason: String,
)

/** The drafts a request made, and what it left out. */
data class ProposalResult(
    val entries: List<RecordView<JournalEntry>>,
    val skipped: List<SkippedRecord>,
)
