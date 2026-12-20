package bg.taxfiller.identity.entity

import java.time.Instant

/** One row of the legacy `consent` table: what the user agreed to, which version of the text, and when. */
data class ConsentEntity(
    val kind: String,
    val version: String,
    val givenAt: Instant,
)

/** One row of `consent_record` (D15): a decision on one purpose, append-only; the newest row of a purpose wins. */
data class ConsentRecordEntity(
    val purpose: String,
    val version: String,
    /** `given` or `withdrawn`. */
    val decision: String,
    /** `web` or `app`; null for rows carried over from the legacy table. */
    val channel: String?,
    val decidedAt: Instant,
)

/** V07: an account to tell about a new version of a legal document: its id and the address the e-mail goes to. */
data class NoticeRecipientEntity(
    val userId: java.util.UUID,
    val email: String,
)

/** V16: one row of `legal_change_notice`: the account was told about [document] at [version] at [notifiedAt]. */
data class LegalNoticeEntity(
    val document: String,
    val version: String,
    val notifiedAt: Instant,
)
