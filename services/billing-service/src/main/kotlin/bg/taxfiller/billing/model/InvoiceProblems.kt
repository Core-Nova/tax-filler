package bg.taxfiller.billing.model

import bg.taxfiller.web.ProblemException
import org.springframework.http.HttpStatus
import java.math.BigDecimal

// Why a firm's invoice or note is not issued yet (V50). Field names, line positions and codes only, never a value.

private const val MISSING = "missing"
private const val LINES = "lines"

/** 422 `issuer_details_missing`: the firm has not stated its own details for invoices (`PUT /v1/settings`); [missing] names them. */
class IssuerDetailsMissingException(
    missing: List<String>,
) : ProblemException(
        HttpStatus.UNPROCESSABLE_ENTITY,
        "issuer_details_missing",
        "State the firm's details for invoices in the billing settings first",
        extensions = mapOf(MISSING to missing),
    )

/** 422 `recipient_details_missing`: neither the draft nor the request states the client's [missing] details. */
class RecipientDetailsMissingException(
    missing: List<String>,
) : ProblemException(
        HttpStatus.UNPROCESSABLE_ENTITY,
        "recipient_details_missing",
        "State the client's details for this document first",
        extensions = mapOf(MISSING to missing),
    )

/** 422 `tax_event_date_required`: the billed period is over, so the date of the tax event is not simply today. */
class TaxEventDateRequiredException :
    ProblemException(
        HttpStatus.UNPROCESSABLE_ENTITY,
        "tax_event_date_required",
        "The billed period is over: state the date of the tax event",
    )

/** 422 `no_vat_reason_required`: the [lines] (positions from 0) carry no VAT and do not say on what ground. */
class NoVatReasonRequiredException(
    lines: List<Int>,
) : ProblemException(
        HttpStatus.UNPROCESSABLE_ENTITY,
        "no_vat_reason_required",
        "State the ground for charging no VAT",
        extensions = mapOf(LINES to lines),
    )

/** 422 `vat_not_registered`: the [lines] (positions from 0) carry VAT although the firm is not registered for it. */
class VatNotRegisteredException(
    lines: List<Int>,
) : ProblemException(
        HttpStatus.UNPROCESSABLE_ENTITY,
        "vat_not_registered",
        "A firm that is not registered for VAT cannot charge it",
        extensions = mapOf(LINES to lines),
    )

/** 422 `credit_too_high`: more than what is left to credit; `creditable` is that rest with VAT, in the invoice's currency. */
class CreditTooHighException(
    creditable: BigDecimal,
) : ProblemException(
        HttpStatus.UNPROCESSABLE_ENTITY,
        "credit_too_high",
        "This is more than what is left to credit",
        extensions = mapOf("creditable" to InvoiceMath.text(creditable)),
    )
