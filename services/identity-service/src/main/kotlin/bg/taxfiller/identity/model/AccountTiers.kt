package bg.taxfiller.identity.model

/**
 * The account tier (AC02). A personal account files for its owner; an accountant account may also work for clients. The
 * tier is `accountant` exactly while the N01 accountant profile is verified and the account holds the ACCOUNTANT role.
 * Access tokens carry it as the `tier` claim ([CLAIM]).
 */
enum class AccountTier(
    val code: String,
) {
    PERSONAL("personal"),
    ACCOUNTANT("accountant"),
    ;

    companion object {
        /** The access-token claim with the tier of the account in `sub`; on an exchanged token it is in `act` instead. */
        const val CLAIM = "tier"

        /** Unknown or missing values read as personal: a tier never widens by accident. */
        fun of(code: String?): AccountTier = entries.firstOrNull { it.code == code } ?: PERSONAL
    }
}

/** Why going back to a personal account is refused now (409 with this code). */
enum class DowngradeBlock(
    val code: String,
) {
    /** The account is personal already. */
    ALREADY_PERSONAL("already_personal"),

    /** Clients' grants held as their accountant are still active: the accountant ends them first (or the clients do). */
    ACTIVE_GRANTS("downgrade_blocked_active_grants"),

    /** The account is an active partner of a firm: the firm needs a partner who is an accountant. */
    FIRM_PARTNER("downgrade_blocked_firm_partner"),
}

/** Where an account stands: its tier and the state of its request to be an accountant (null before the first one). */
data class TierSummary(
    val tier: AccountTier,
    val request: AccountantProfile?,
    /** Why a downgrade would be refused now, or null when it is allowed (always set for a personal account). */
    val downgradeBlock: DowngradeBlock?,
)
