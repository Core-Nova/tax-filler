package bg.taxfiller.engine.rules.corporate

/** The keys of the working paper's fixed lines; the pack has the text of each. */
object CorporateLines {
    const val INCOME = "INCOME"
    const val NET_SALES = "NET_SALES"
    const val EXPENSES = "EXPENSES"
    const val ACCOUNTING_PROFIT = "ACCOUNTING_PROFIT"
    const val ACCOUNTING_LOSS = "ACCOUNTING_LOSS"
    const val SEPARATE_INCOME = "SEPARATE_INCOME"
    const val SEPARATE_EXPENSES = "SEPARATE_EXPENSES"
    const val BASE_PROFIT = "BASE_PROFIT"
    const val BASE_LOSS = "BASE_LOSS"
    const val INCREASES = "INCREASES"
    const val DECREASES = "DECREASES"
    const val TAX_PROFIT = "TAX_PROFIT"
    const val TAX_LOSS = "TAX_LOSS"
    const val TAX = "TAX"
    const val RELIEF = "RELIEF"
    const val ANNUAL_TAX = "ANNUAL_TAX"
    const val ADVANCES_PAID = "ADVANCES_PAID"
    const val TO_PAY = "TO_PAY"
    const val OVERPAID = "OVERPAID"
    const val INTEREST = "INTEREST"
    const val EXPENSE_TAX = "EXPENSE_TAX"
    const val TOTAL_DUE = "TOTAL_DUE"
    val ALL =
        setOf(INCOME, NET_SALES, EXPENSES, ACCOUNTING_PROFIT, ACCOUNTING_LOSS, SEPARATE_INCOME, SEPARATE_EXPENSES, BASE_PROFIT, BASE_LOSS) +
            setOf(INCREASES, DECREASES, TAX_PROFIT, TAX_LOSS, TAX, RELIEF, ANNUAL_TAX, ADVANCES_PAID, TO_PAY, OVERPAID, INTEREST) +
            setOf(EXPENSE_TAX, TOTAL_DUE)
}

/** The adjustments the engine computes itself. */
object CorporateComputedAdjustments {
    const val DEPRECIATION = "DEPRECIATION"
    const val DONATIONS = "DONATIONS"
    const val THIN_CAPITALISATION = "THIN_CAPITALISATION"
    const val LOSS = "LOSS"
    const val HIDDEN_DISTRIBUTION = "HIDDEN_DISTRIBUTION"
    val ALL = setOf(DEPRECIATION, DONATIONS, THIN_CAPITALISATION, LOSS, HIDDEN_DISTRIBUTION)
}

/** Every rule the calculators may report; the pack has the text of each. */
object CorporateRules {
    const val STATEMENTS_INCONSISTENT = "corporate.statements_inconsistent"
    const val HIDDEN_DISTRIBUTION = "corporate.hidden_distribution"
    const val DIFFERENCE_OVERDRAWN = "corporate.difference_overdrawn"
    const val DEPRECIATION_NO_ASSETS = "corporate.depreciation_no_assets"
    const val ASSET_RATE_ABOVE_CAP = "corporate.asset_rate_above_cap"
    const val ASSET_OPTION_UNPROVEN = "corporate.asset_option_unproven"
    const val ASSET_YEARS_MISSING = "corporate.asset_years_missing"
    const val ASSET_OVERDRAWN = "corporate.asset_overdrawn"
    const val ASSET_BELOW_THRESHOLD = "corporate.asset_below_threshold"
    const val DONATION_NOT_RECOGNISED = "corporate.donation_not_recognised"
    const val THIN_CAP_UNPROVEN = "corporate.thin_cap_unproven"
    const val INTEREST_TOTAL_MISSING = "corporate.interest_total_missing"
    const val INTEREST_LIMIT = "corporate.interest_limit"
    const val LOSS_OVERDRAWN = "corporate.loss_overdrawn"
    const val LOSS_EXPIRED = "corporate.loss_expired"
    const val LOSS_FOREIGN = "corporate.loss_foreign"
    const val ADVANCES_MISSING = "corporate.advances_missing"
    const val INTEREST_RATE_MISSING = "corporate.interest_rate_missing"
    const val EXPENSE_DEBTS_UNKNOWN = "corporate.expense_debts_unknown"
    const val EXPENSE_POOLED = "corporate.expense_pooled"
    const val EXPENSE_CHOICE_MISSING = "corporate.expense_choice_missing"
    const val EXPENSE_TAXED_AS_INCOME = "corporate.expense_taxed_as_income"
    const val ADVANCE_SALES_MISSING = "corporate.advance_sales_missing"
    const val ADVANCE_FORECAST_LOW = "corporate.advance_forecast_low"
    const val ADVANCE_NOT_VOLUNTARY = "corporate.advance_not_voluntary"
    const val DISTRIBUTION_MISSING = "corporate.distribution_missing"
    const val STATEMENTS_NOT_ADOPTED = "corporate.statements_not_adopted"
    const val DECISION_NOT_MINUTED = "corporate.decision_not_minuted"
    const val PROFIT_TOO_LOW = "corporate.profit_too_low"
    const val TREATY_NO_PROOF = "corporate.treaty_no_proof"
    const val TREATY_NOT_APPLICABLE = "corporate.treaty_not_applicable"
    const val TREATY_NOT_LOWER = "corporate.treaty_not_lower"
    const val TREATY_REQUEST = "corporate.treaty_request"
    const val TREATY_TOTAL_MISSING = "corporate.treaty_total_missing"
    const val PAYMENT_CONDITIONS = "corporate.payment_conditions"
    const val SIZE_HISTORY_SHORT = "corporate.size_history_short"
    const val SIZE_FINANCING_MISSING = "corporate.size_financing_missing"

    val ALL =
        setOf(STATEMENTS_INCONSISTENT, HIDDEN_DISTRIBUTION, DIFFERENCE_OVERDRAWN, DEPRECIATION_NO_ASSETS, ASSET_RATE_ABOVE_CAP) +
            setOf(ASSET_OPTION_UNPROVEN, ASSET_YEARS_MISSING, ASSET_OVERDRAWN, ASSET_BELOW_THRESHOLD, DONATION_NOT_RECOGNISED) +
            setOf(THIN_CAP_UNPROVEN, INTEREST_LIMIT, LOSS_OVERDRAWN, LOSS_EXPIRED, LOSS_FOREIGN, ADVANCES_MISSING) +
            setOf(INTEREST_RATE_MISSING, EXPENSE_DEBTS_UNKNOWN, EXPENSE_CHOICE_MISSING, EXPENSE_TAXED_AS_INCOME) +
            setOf(ADVANCE_SALES_MISSING, ADVANCE_FORECAST_LOW, ADVANCE_NOT_VOLUNTARY, DISTRIBUTION_MISSING, STATEMENTS_NOT_ADOPTED) +
            setOf(DECISION_NOT_MINUTED, PROFIT_TOO_LOW, TREATY_NO_PROOF, TREATY_NOT_APPLICABLE, TREATY_NOT_LOWER, TREATY_REQUEST) +
            setOf(TREATY_TOTAL_MISSING, PAYMENT_CONDITIONS, SIZE_HISTORY_SHORT, SIZE_FINANCING_MISSING) +
            setOf(INTEREST_TOTAL_MISSING, EXPENSE_POOLED)
}

/** When an unconfirmed rule or a missing check of `corporate.yaml` matters; the entity kind itself is a topic too. */
object CorporateTopics {
    const val RETURN = "RETURN"
    const val DEPRECIATION = "DEPRECIATION"
    const val LOSS_LEFT = "LOSS_LEFT"
    const val EXPENSE_TAX = "EXPENSE_TAX"
    const val RELIEF = "RELIEF"
    const val THIN_CAPITALISATION = "THIN_CAPITALISATION"
    const val FORECAST_INTEREST = "FORECAST_INTEREST"
    const val ADVANCES = "ADVANCES"
    const val WITHHOLDING = "WITHHOLDING"
    const val SIZE = "SIZE"
    val ALL =
        setOf(RETURN, DEPRECIATION, LOSS_LEFT, EXPENSE_TAX, RELIEF, THIN_CAPITALISATION, FORECAST_INTEREST, ADVANCES, WITHHOLDING, SIZE)
}
