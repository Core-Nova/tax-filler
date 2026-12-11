package bg.taxfiller.insights.repository

/** The access filter every read query applies, exactly as the source services filter their lists. */
internal object Visibility {
    /**
     * The row's client is one the caller may see (alias `f`, parameters `viewer` and `seeRestricted`): no client, or a
     * client that is not restricted, or one the caller is assigned to, or a role holding `client.restricted.read`.
     */
    const val VISIBLE =
        "(f.client_id is null or cast(:seeRestricted as boolean) or not exists (select 1 from client_access ca " +
            "where ca.firm_id = f.firm_id and ca.client_id = f.client_id and ca.restricted " +
            "and not (cast(:viewer as text) = any(ca.members))))"
}
