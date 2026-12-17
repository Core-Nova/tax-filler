package bg.taxfiller.jurisdictions.xt

/**
 * The XT computation as tax-engine returns it (`/v1/XT/2026/compute` answers this object unchanged) and as a preparation
 * stores it. Money is a decimal string with two places, in [currency]. Texts are language maps (`{ en: ... }`).
 * `issues` has the shape every adapter's document shares (severity, code, refs, text): submission-service refuses a
 * preparation with an ERROR issue by reading it.
 */
data class XtReturn(
    val country: String,
    val taxYear: Int,
    val packVersion: String,
    val packChecksum: String?,
    val currency: String,
    val wages: String,
    val taxDue: String,
    val withheld: String,
    val balance: String,
    val formRows: List<XtRow>,
    val steps: List<XtStep>,
    val issues: List<XtIssue>,
    val verify: List<String>,
)

/** A filled row of form XT-1. */
data class XtRow(
    val code: String,
    val label: Map<String, String>,
    val value: String,
)

/** One step of the explanation. */
data class XtStep(
    val id: String,
    val label: Map<String, String>,
    val value: String,
    val legalRef: String?,
    val refs: List<String>,
)

/** One issue of the computation. */
data class XtIssue(
    val severity: String,
    val code: String,
    val refs: List<String>,
    val text: Map<String, String>,
)
