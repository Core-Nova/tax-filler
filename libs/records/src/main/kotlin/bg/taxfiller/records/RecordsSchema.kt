package bg.taxfiller.records

/**
 * The tables this library reads and writes. A firm service copies [TABLES] into its first Flyway migration (the
 * library runs no migrations of its own) and calls [rowLevelSecurity] for each firm-owned table, these included.
 */
object RecordsSchema {
    val TABLES: String =
        """
        create table record_activity (
            id          uuid primary key,
            firm_id     uuid not null,
            record_type text not null,
            record_id   uuid not null,
            at          timestamptz not null,
            actor_id    text not null,
            kind        text not null check (kind in ('created','edited','transition','deleted','restored','comment','system')),
            from_status text,
            to_status   text,
            changes     text[] not null default '{}',
            note        text check (note is null or length(note) <= 500)
        );
        create index record_activity_record on record_activity (firm_id, record_type, record_id, at desc, id desc);

        create table idempotency_key (
            firm_id      uuid not null,
            key          uuid not null,
            request_hash text not null,
            status       integer not null,
            body         text not null,
            created_at   timestamptz not null,
            primary key (firm_id, key)
        );

        create table client_access (
            firm_id    uuid not null,
            client_id  uuid not null,
            restricted boolean not null,
            members    text[] not null default '{}',
            primary key (firm_id, client_id)
        );

        create table member_status (
            firm_id    uuid not null,
            member_sub text not null,
            active     boolean not null,
            primary key (firm_id, member_sub)
        );
        """.trimIndent()

    /** The tables above that hold a `firm_id`, for [rowLevelSecurity]. */
    val FIRM_TABLES = listOf("record_activity", "idempotency_key", "client_access", "member_status")

    /**
     * The portal contacts' access (`practice.portal.access_changed.v1`), for a service that serves portal contacts and
     * wires `AccessProjection(jdbc, portal = true)`: one row per active portal access, the account it links to a client
     * group with the rights (`sign`, `pay`, `upload`, `approve`) and the entities it may use (empty: all of the group).
     * Copy it into a migration and call [rowLevelSecurity] for each of [PORTAL_FIRM_TABLES].
     */
    val PORTAL_TABLES: String =
        """
        create table portal_access (
            firm_id     uuid not null,
            access_id   uuid not null,
            account_sub text not null,
            client_id   uuid not null,
            rights      text[] not null default '{}',
            entity_ids  text[] not null default '{}',
            primary key (firm_id, access_id)
        );
        create index portal_access_account on portal_access (firm_id, account_sub, client_id);
        """.trimIndent()

    /** The firm-owned table of [PORTAL_TABLES]. */
    val PORTAL_FIRM_TABLES = listOf("portal_access")

    /**
     * Row-level security on [table]: only rows of the firm bound by [FirmScope.bind] in this transaction are seen or
     * written; with no firm bound, none. Forced, so it holds for the table owner (the service's own role) too. This is
     * the second line of defence: every repository query still filters by `firm_id`.
     */
    fun rowLevelSecurity(table: String): String {
        require(table.matches(Regex("^[a-z_][a-z0-9_]*$"))) { "not a table name: $table" }
        return """
            alter table $table enable row level security;
            alter table $table force row level security;
            create policy ${table}_firm on $table
                using (firm_id = nullif(current_setting('${FirmScope.SETTING}', true), '')::uuid)
                with check (firm_id = nullif(current_setting('${FirmScope.SETTING}', true), '')::uuid);
            """.trimIndent()
    }
}
