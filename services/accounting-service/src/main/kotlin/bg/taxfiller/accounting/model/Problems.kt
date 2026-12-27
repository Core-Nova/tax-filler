package bg.taxfiller.accounting.model

import bg.taxfiller.web.ProblemException
import org.springframework.http.HttpStatus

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

/** 409 `entries_changed`: somebody changed the ledgers while the return was being computed. */
class EntriesChangedException : ProblemException(HttpStatus.CONFLICT, "entries_changed", "The ledgers changed meanwhile; try again")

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
