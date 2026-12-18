package bg.taxfiller.practice.model

import java.time.LocalDate
import java.util.UUID

/**
 * What the authorities register (AF33) knows about a power of attorney's scope: the authority it is given to
 * (`nra` for the National Revenue Agency, `nssi` for the National Social Security Institute) and what it covers.
 * The legal form a power of attorney needs for each authority is `[verify]` (skills/tax-law/bg/authorities).
 */
object Authorities {
    const val NRA = "nra"
    const val NSSI = "nssi"
    val ALL = listOf(NRA, NSSI)

    const val FILING = "filing"
    const val ESERVICES = "eservices"
    const val REPRESENTATION = "representation"
    val CAPABILITIES = setOf(FILING, ESERVICES, REPRESENTATION)

    const val HOLDER_MEMBER = "member"
    const val HOLDER_FIRM = "firm"

    /** The authorities a power of attorney's `scope` (the register's older field) is given to: `general` covers both. */
    fun of(scope: String?): Set<String> =
        when (scope) {
            "tax_authority", "vat" -> setOf(NRA)
            "social_security" -> setOf(NSSI)
            "general" -> setOf(NRA, NSSI)
            else -> emptySet()
        }

    /** Days before the expiry at which the sweep announces; the last one is the day itself (or after). */
    const val FIRST_WARNING = 30
    const val LAST_WARNING = 7
}

/** How near an expiry is: 30 days or fewer, 7 days or fewer, or reached. */
enum class ExpiryThreshold(
    val code: String,
) {
    DAYS_30("30"),
    DAYS_7("7"),
    EXPIRED("expired"),
    ;

    companion object {
        /** The sharpest threshold [expiresOn] has reached on [today], or null when it is still more than 30 days away. */
        fun reached(
            expiresOn: LocalDate,
            today: LocalDate,
        ): ExpiryThreshold? =
            when {
                !expiresOn.isAfter(today) -> EXPIRED
                !expiresOn.isAfter(today.plusDays(Authorities.LAST_WARNING.toLong())) -> DAYS_7
                !expiresOn.isAfter(today.plusDays(Authorities.FIRST_WARNING.toLong())) -> DAYS_30
                else -> null
            }
    }
}

/** One member (or the firm's power) who may file for an entity at an authority. */
data class Filer(
    val memberId: String,
    /** `member_poa` (a power given to this member) or `firm_poa` (the firm's power, the member assigned to the client). */
    val via: String,
    val poaId: UUID,
    val validTo: LocalDate?,
)

/** The firm's own power of attorney for an entity at an authority, when it holds one that is valid today. */
data class FirmPower(
    val poaId: UUID,
    val validTo: LocalDate?,
)

/** The answer to "who may file for this entity at this authority today". */
data class FilingAuthority(
    val entityId: UUID,
    val authority: String,
    val asOf: LocalDate,
    val filers: List<Filer>,
    val firmPower: FirmPower?,
)
