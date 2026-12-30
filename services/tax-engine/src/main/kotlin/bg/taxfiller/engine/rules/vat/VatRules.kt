package bg.taxfiller.engine.rules.vat

/** The stable codes of the VAT findings (texts and severities: `vat-findings.yaml`; [VatPackCheck] compares the two). */
object VatRules {
    const val FILE_RECORD_LENGTH = "file.record_length"
    const val FILE_CHARSET = "file.charset"
    const val FILE_FIELD_LENGTH = "file.field_length"
    const val FILE_FIELD_FORMAT = "file.field_format"
    const val FILE_TEXT_CUT = "file.text_cut"
    const val FILE_PACKAGE = "file.package"
    const val FILE_REQUIRED = "file.required"
    const val PERIOD_VALID = "period.valid"
    const val PERIOD_ALREADY_FILED = "period.already_filed"
    const val ROW_SERIAL = "row.serial"
    const val ROW_BRANCH_ORDER = "row.branch_order"
    const val ROW_BRANCH_UNKNOWN = "row.branch_unknown"
    const val ROW_TYPE_LEDGER = "row.type_ledger"
    const val ROW_OPERATION_KIND = "row.operation_kind"
    const val ROW_AMOUNT_COLUMN = "row.amount_column"
    const val ROW_REGISTRATION_COLUMNS = "row.registration_columns"
    const val ROW_SAME_SIGN = "row.same_sign"
    const val ROW_CASH_SCHEME = "row.cash_scheme"
    const val ROW_SALES_SUMS = "row.sales_sums"
    const val ROW_NAME_WITH_ID = "row.name_with_id"
    const val ROW_CALL_OFF = "row.call_off"
    const val RETURN_LEDGER_SUMS = "return.ledger_sums"
    const val RETURN_COUNTS = "return.counts"
    const val RETURN_TOTALS = "return.totals"
    const val RETURN_COEFFICIENT = "return.coefficient"
    const val RETURN_ANNUAL_ADJUSTMENT = "return.annual_adjustment"
    const val VIES_REQUIRED = "vies.required"
    const val VIES_PARTNER_PREFIX = "vies.partner_prefix"
    const val VIES_TOTALS = "vies.totals"
    const val ROW_VAT_RATE = "row.vat_rate"
    const val ROW_COUNTERPARTY_ID = "row.counterparty_id"
    const val ROW_INVOICE_NUMBER = "row.invoice_number"
    const val ROW_DUPLICATE = "row.duplicate"
    const val ROW_CREDIT_PERIOD = "row.credit_period"
    const val ROW_CREDIT_NOTE_SIGN = "row.credit_note_sign"
    const val ROW_NO_CREDIT = "row.no_credit"
    const val REVERSE_BOTH_LEDGERS = "reverse.both_ledgers"
    const val REVERSE_MISSING = "reverse.missing"
    const val DOC_ISSUE_TIME = "doc.issue_time"
    const val REFUND_CELLS = "refund.cells"
    const val REFUND_CREDIT_MONTH = "refund.credit_month"
    const val REFUND_CREDIT_EXPIRED = "refund.credit_expired"
    const val REFUND_LAST_MONTH = "refund.last_month"
    const val REFUND_ADDED_CREDIT = "refund.added_credit"

    /** Every code this package can raise. */
    val all: Set<String> =
        setOf(
            FILE_RECORD_LENGTH,
            FILE_CHARSET,
            FILE_FIELD_LENGTH,
            FILE_FIELD_FORMAT,
            FILE_TEXT_CUT,
            FILE_PACKAGE,
            FILE_REQUIRED,
            PERIOD_VALID,
            PERIOD_ALREADY_FILED,
            ROW_SERIAL,
            ROW_BRANCH_ORDER,
            ROW_BRANCH_UNKNOWN,
            ROW_TYPE_LEDGER,
            ROW_OPERATION_KIND,
            ROW_AMOUNT_COLUMN,
            ROW_REGISTRATION_COLUMNS,
            ROW_SAME_SIGN,
            ROW_CASH_SCHEME,
            ROW_SALES_SUMS,
            ROW_NAME_WITH_ID,
            ROW_CALL_OFF,
            RETURN_LEDGER_SUMS,
            RETURN_COUNTS,
            RETURN_TOTALS,
            RETURN_COEFFICIENT,
            RETURN_ANNUAL_ADJUSTMENT,
            VIES_REQUIRED,
            VIES_PARTNER_PREFIX,
            VIES_TOTALS,
            ROW_VAT_RATE,
            ROW_COUNTERPARTY_ID,
            ROW_INVOICE_NUMBER,
            ROW_DUPLICATE,
            ROW_CREDIT_PERIOD,
            ROW_CREDIT_NOTE_SIGN,
            ROW_NO_CREDIT,
            REVERSE_BOTH_LEDGERS,
            REVERSE_MISSING,
            DOC_ISSUE_TIME,
            REFUND_CELLS,
            REFUND_CREDIT_MONTH,
            REFUND_CREDIT_EXPIRED,
            REFUND_LAST_MONTH,
            REFUND_ADDED_CREDIT,
        )
}
