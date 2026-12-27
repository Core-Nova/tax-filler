package bg.taxfiller.accounting.model.books

import bg.taxfiller.accounting.model.AccountingPermissions
import bg.taxfiller.accounting.model.RecordTypes
import bg.taxfiller.records.StateMachine
import bg.taxfiller.records.Tone
import bg.taxfiller.records.Transition
import com.fasterxml.jackson.annotation.JsonValue

/** Where an account stands: in the balance (asset, liability, equity) or in the result of the year. */
enum class AccountType(
    @get:JsonValue val key: String,
) {
    ASSET("asset"),
    LIABILITY("liability"),
    EQUITY("equity"),
    INCOME("income"),
    EXPENSE("expense"),
    ;

    /** Income and expense are emptied into the result when a year is closed; until then they keep their balance. */
    val ofResult: Boolean get() = this == INCOME || this == EXPENSE
}

/** What the service does with an account beside summing it. */
enum class AccountRole(
    @get:JsonValue val key: String,
) {
    /** Its balance is never negative. */
    CASH("cash"),

    /** Bank movements are matched against it. */
    BANK("bank"),

    /** Its lines are open items of partners until they are settled. */
    RECEIVABLE("receivable"),
    PAYABLE("payable"),

    /** Income and expense are carried here at the end of the year. */
    RESULT("result"),
    ;

    val keepsOpenItems: Boolean get() = this == RECEIVABLE || this == PAYABLE
}

/**
 * What the yearly closing asks about an account. The corporate return is proposed from these, never from account numbers,
 * because every company has its own chart.
 */
enum class AccountTag(
    @get:JsonValue val key: String,
) {
    REPRESENTATIVE("representative"),
    SOCIAL_IN_KIND("social_in_kind"),
    FINE("fine"),
    DONATION("donation"),
    UNDOCUMENTED("undocumented"),
    PRIVATE_USE("private_use"),
    RELATED_PARTY("related_party"),
    DEPRECIATION("depreciation"),
    INCOME_TAX("income_tax"),
}

/** One account of a client company's own chart. [currency] null: the currency of the books. */
data class BookAccount(
    val code: String,
    val name: String,
    val nameEn: String? = null,
    val type: AccountType,
    val role: AccountRole? = null,
    val taxTag: AccountTag? = null,
    val currency: String? = null,
    /** The account this one breaks down (an analytic account). */
    val parentCode: String? = null,
    /** From the service's starting list, and nobody has confirmed the number and name for this company yet. */
    val verify: Boolean = false,
    /** `list` (the starting list) or `own`. */
    val origin: String = OWN,
) {
    companion object {
        const val LIST = "list"
        const val OWN = "own"
    }
}

/** An account is `active`, or `closed`: kept with its lines, and nothing more is entered in it. */
object AccountStatus {
    const val ACTIVE = "active"
    const val CLOSED = "closed"

    val MACHINE =
        StateMachine<Unit>(
            RecordTypes.BOOK_ACCOUNT,
            mapOf(ACTIVE to Tone.SUCCESS, CLOSED to Tone.NEUTRAL),
            listOf(
                Transition("close", setOf(ACTIVE), CLOSED, AccountingPermissions.WRITE),
                Transition("restore", setOf(CLOSED), ACTIVE, AccountingPermissions.WRITE),
            ),
        )
}

/** Which accounts a list shows, beside the common filters. */
data class AccountFilter(
    val type: String? = null,
    val role: String? = null,
    /** The beginning of the number, or part of the name. */
    val text: String? = null,
)
