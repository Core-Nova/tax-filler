package bg.taxfiller.accounting.mapper

import bg.taxfiller.accounting.dto.RecordListParams
import bg.taxfiller.accounting.model.Caller
import bg.taxfiller.accounting.model.ListQuery
import bg.taxfiller.accounting.model.PageView
import bg.taxfiller.accounting.model.RecordTypes
import bg.taxfiller.accounting.model.RecordView
import bg.taxfiller.accounting.model.ValidationFailedException
import bg.taxfiller.records.RecordEnvelope
import bg.taxfiller.records.RecordPage
import bg.taxfiller.security.FirmClaims
import bg.taxfiller.security.Principal
import bg.taxfiller.web.NotFoundException
import com.fasterxml.jackson.databind.ObjectMapper
import java.time.LocalDate
import java.time.YearMonth
import java.util.UUID

/** What every endpoint reads from and writes to HTTP the same way: the caller, list queries and record envelopes. */
class RequestMapper(
    private val json: ObjectMapper,
) {
    /** The caller in their active firm; a token without one has no firm records (404). */
    fun caller(principal: Principal): Caller {
        val firm = FirmClaims.firmOrNull(principal) ?: throw NotFoundException()
        return Caller(principal, firm)
    }

    fun query(
        params: RecordListParams,
        statuses: Set<String>,
    ): ListQuery = ListQuery(params.client, params.entity, status(params.status, statuses), limit(params.limit), params.cursor)

    fun status(
        status: String?,
        known: Set<String>,
    ): String? = status?.also { if (it !in known) throw ValidationFailedException("status", "invalid") }

    /** A month filter, `YYYY-MM`. */
    fun month(text: String?): YearMonth? =
        text?.let { runCatching { YearMonth.parse(it) }.getOrNull() ?: throw ValidationFailedException("month", "invalid") }

    /** A day filter, `YYYY-MM-DD`; 400 on [field] otherwise. */
    fun day(
        text: String?,
        field: String,
    ): LocalDate? = text?.let { runCatching { LocalDate.parse(it) }.getOrNull() ?: throw ValidationFailedException(field, "invalid") }

    fun limit(
        limit: Int?,
        max: Int = ListQuery.MAX_LIMIT,
    ): Int = (limit ?: ListQuery.DEFAULT_LIMIT).also { if (it !in 1..max) throw ValidationFailedException("limit", "invalid") }

    /** The `Idempotency-Key` header as a UUID: 400 `validation_failed` when it is missing or not one. */
    fun key(header: String?): UUID {
        val key = header ?: throw ValidationFailedException(IDEMPOTENCY_KEY, "required")
        return runCatching { UUID.fromString(key) }.getOrNull() ?: throw ValidationFailedException(IDEMPOTENCY_KEY, "invalid")
    }

    /** The request as sent, for the hash of its `Idempotency-Key`. */
    fun text(body: Any): String = json.writeValueAsString(body)

    fun <T, D> envelope(
        view: RecordView<T>,
        data: D,
    ): RecordEnvelope<D> {
        val record = view.record
        val path = "/v1/${PATHS.getValue(view.type)}/${record.id}"
        return RecordEnvelope(
            id = record.id,
            type = view.type,
            version = record.version,
            firmId = record.firmId,
            data = data,
            status = view.status,
            actions = view.actions,
            lock = view.lock,
            links = mapOf("self" to path, "history" to "$path/history"),
            createdAt = record.createdAt,
            updatedAt = record.updatedAt,
        )
    }

    fun <T, D> page(
        page: PageView<T>,
        envelope: (RecordView<T>) -> RecordEnvelope<D>,
    ): RecordPage<D> = RecordPage(page.items.map(envelope), page.nextCursor, page.counts)

    private companion object {
        const val IDEMPOTENCY_KEY = "Idempotency-Key"

        /** The path of each record type. */
        val PATHS =
            mapOf(
                RecordTypes.PROFILE to "accounting-profiles",
                RecordTypes.VAT_PERIOD to "vat/periods",
                RecordTypes.VAT_ENTRY to "vat/entries",
                RecordTypes.PAYROLL_PERSON to "payroll/people",
                RecordTypes.PAYROLL_CONTRACT to "payroll/contracts",
                RecordTypes.PAYROLL_ABSENCE to "payroll/absences",
                RecordTypes.PAYROLL_CIVIL_PAYMENT to "payroll/civil-payments",
                RecordTypes.PAYROLL_RUN to "payroll/runs",
                RecordTypes.BOOK_ACCOUNT to "books/accounts",
                RecordTypes.JOURNAL_ENTRY to "books/entries",
                RecordTypes.BANK_MOVEMENT to "books/bank-movements",
                RecordTypes.FIXED_ASSET to "books/assets",
                RecordTypes.BOOK_MONTH to "books/months",
                RecordTypes.BOOK_YEAR to "books/years",
                RecordTypes.CORPORATE_YEAR to "corporate/years",
            )
    }
}
