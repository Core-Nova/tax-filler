package bg.taxfiller.accounting.model

import java.time.Instant

/** The firm's own choices for its bookkeeping. [version] 0 means nobody changed the defaults yet. */
data class AccountingSettings(
    val version: Int = 0,
    /** A second person approves every VAT month before it is closed (a firm with one member approves alone). */
    val requireApproval: Boolean = true,
    val updatedAt: Instant? = null,
    val updatedBy: String? = null,
)
