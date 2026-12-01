package bg.taxfiller.security.authz

/**
 * The grants revoked since their tokens were issued ([DecisionContext.revokedGrantIds]). identity-service reads its own
 * table; the other services that decide on delegated tokens keep a cache fed by `identity.grant.revoked.v1`
 * (libs/messaging `RevokedGrantCache`, PV11). A service that holds none passes [NONE].
 */
fun interface RevokedGrants {
    fun ids(): Set<String>

    companion object {
        /** Nothing tracked: a revoked grant ends with its 5-minute delegated token. */
        val NONE: RevokedGrants = RevokedGrants { emptySet() }
    }
}
