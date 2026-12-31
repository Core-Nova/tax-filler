package bg.taxfiller.identity.repository

/** SQL conditions on `app_user u` that every purge of accounts shares, so one safeguard is written once. */
internal object PurgeConditions {
    const val STAFF =
        "exists (select 1 from role_assignment r where r.user_id = u.id and r.role in ('SUPPORT', 'ADMIN', 'ANALYST'))"

    /** The person's own workspace still holds clients that never claimed their own account (AC06). */
    const val WORKSPACE_CLIENTS =
        "exists (select 1 from taxpayer t join workspace_member wm on wm.workspace_id = t.workspace_id " +
            "where wm.user_id = u.id and wm.role = 'owner' and t.kind = 'managed')"
}
