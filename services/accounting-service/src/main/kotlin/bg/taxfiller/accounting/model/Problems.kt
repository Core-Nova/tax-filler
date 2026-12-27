package bg.taxfiller.accounting.model

import bg.taxfiller.web.ProblemException
import org.springframework.http.HttpStatus
import java.time.YearMonth

/** One refused field: its name and a stable code (`required`, `not_found`, `overlaps`, ...). Never its value. */
data class FieldProblem(
    val field: String,
    val code: String,
)

/** 400 `validation_failed` raised by the service itself, with the `errors` member Spring's request validation writes. */
class ValidationFailedException(
    errors: List<FieldProblem>,
) : ProblemException(
        HttpStatus.BAD_REQUEST,
        "validation_failed",
        "Some fields are not valid",
        extensions = mapOf("errors" to errors.map { mapOf("field" to it.field, "code" to it.code) }),
    ) {
    constructor(field: String, code: String) : this(listOf(FieldProblem(field, code)))
}

/** 422 `not_vat_registered`: the profile names no VAT registration in the month. */
class NotVatRegisteredException :
    ProblemException(HttpStatus.UNPROCESSABLE_ENTITY, "not_vat_registered", "The profile names no VAT registration in this month")

/** 422 `period_incomplete`: something is missing before the month can be checked; [missing] names it. */
class PeriodIncompleteException(
    missing: List<String>,
) : ProblemException(
        HttpStatus.UNPROCESSABLE_ENTITY,
        "period_incomplete",
        "Finish the month first",
        extensions = mapOf("missing" to missing),
    )

/** 422 `return_blocked`: tax-engine's rules refuse the month; [codes] are the rules, never a value. */
class ReturnBlockedException(
    codes: List<String>,
) : ProblemException(
        HttpStatus.UNPROCESSABLE_ENTITY,
        "return_blocked",
        "The return cannot be filed as it is",
        extensions = mapOf("findings" to codes.distinct().sorted()),
    )

/** 422 `payroll_blocked`: tax-engine's rules refuse the payroll month; [codes] are the rules, never a person or an amount. */
class PayrollBlockedException(
    codes: List<String>,
) : ProblemException(
        HttpStatus.UNPROCESSABLE_ENTITY,
        "payroll_blocked",
        "The payroll month cannot be filed as it is",
        extensions = mapOf("findings" to codes.distinct().sorted()),
    )

/** 409 `payroll_not_computed`: the payroll month has no result to show yet. */
class PayrollNotComputedException : ProblemException(HttpStatus.CONFLICT, "payroll_not_computed", "Compute the payroll month first")

/** 409 `payroll_month_locked`: the change touches [months] that are checked or closed; reopen them first. */
class PayrollMonthLockedException(
    months: List<YearMonth>,
) : ProblemException(
        HttpStatus.CONFLICT,
        "payroll_month_locked",
        "Reopen the payroll months this changes first",
        extensions = mapOf("months" to months.distinct().sorted().map { it.toString() }),
    )

/** 409 `entries_changed`: somebody changed the ledgers (or the payroll records) while the month was being computed. */
class EntriesChangedException : ProblemException(HttpStatus.CONFLICT, "entries_changed", "The records changed meanwhile; try again")

/** 409 `previous_year_open`: the tax year before is not there or not closed, so it has no registers to carry on. */
class PreviousYearOpenException : ProblemException(HttpStatus.CONFLICT, "previous_year_open", "Close the year before first")

/** 409 `duplicate_entry`: the same partner, type and number is in the ledger already; `acceptDuplicate` overrides. */
class DuplicateEntryException : ProblemException(HttpStatus.CONFLICT, "duplicate_entry", "This document is in the ledger already")

/** 409 `retention_running`: the entity's bookkeeping must still be kept; [until] is the last day. */
class RetentionRunningException(
    until: String?,
) : ProblemException(
        HttpStatus.CONFLICT,
        "retention_running",
        "The records must still be kept",
        extensions = until?.let { mapOf("keepUntil" to it) }.orEmpty(),
    )

/** 503 `practice_unavailable`: practice-service did not answer. */
class PracticeUnavailableException(
    cause: Throwable? = null,
) : ProblemException(HttpStatus.SERVICE_UNAVAILABLE, "practice_unavailable", "Try again shortly") {
    init {
        cause?.let { initCause(it) }
    }
}

/** 503 `engine_unavailable`: tax-engine did not answer, or not in the contract's shape. */
class EngineUnavailableException(
    cause: Throwable? = null,
) : ProblemException(HttpStatus.SERVICE_UNAVAILABLE, "engine_unavailable", "Try again shortly") {
    init {
        cause?.let { initCause(it) }
    }
}

/** 422 with tax-engine's own code (`vat_not_defined`, `vat_file_unknown`, ...): it refused the request. */
class EngineRefusedException(
    code: String,
) : ProblemException(HttpStatus.UNPROCESSABLE_ENTITY, code, "The rule pack does not take this request")

/** 409 `account_has_balance`: an account is closed only when nothing is left in it. */
class AccountHasBalanceException : ProblemException(HttpStatus.CONFLICT, "account_has_balance", "Clear the balance of the account first")

/** 409 `entry_settled`: another entry settles a line of this one; undo that first. */
class EntrySettledException : ProblemException(HttpStatus.CONFLICT, "entry_settled", "Undo what settles this entry first")

/** 409 `entry_reversed`: the entry was taken back already. */
class EntryReversedException : ProblemException(HttpStatus.CONFLICT, "entry_reversed", "The entry was taken back already")

/** 409 `later_period_closed`: a later month or year of the books is not open, and its balances start from this one. */
class LaterPeriodClosedException : ProblemException(HttpStatus.CONFLICT, "later_period_closed", "Reopen the later periods first")

/** 422 `posting_account_missing`: the rule names account [code], which the company's chart has not, or has closed. */
class PostingAccountMissingException(
    code: String,
) : ProblemException(
        HttpStatus.UNPROCESSABLE_ENTITY,
        "posting_account_missing",
        "The chart has no such active account",
        extensions = mapOf("account" to code),
    )

/** 422 `nothing_to_post`: no rule applies, or everything it would propose is in the books already. */
class NothingToPostException : ProblemException(HttpStatus.UNPROCESSABLE_ENTITY, "nothing_to_post", "There is nothing to propose")
