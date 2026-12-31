package bg.taxfiller.records.erasure

import bg.taxfiller.common.ErasedScope

/**
 * The tables and the trigger behind the deletion of a firm or a client group (V48, ADR 0007). A firm service copies
 * [TABLES] into a migration and calls `guard_erased_scope` for every firm-owned table.
 *
 * `scope_erasure` is both the work list and the mark that stays: ids, times and counts, nothing else. It has no
 * row-level security, because the job looks for work across firms. The trigger refuses to insert or change a row of a
 * firm or client group that has such a mark, so an event that comes late, a request that was under way or a sweep cannot
 * bring deleted data back. Every write takes a shared lock on its firm and the mark is set under the exclusive one: the
 * mark waits for transactions that already wrote, and whoever writes afterwards sees it.
 */
object ErasureSchema {
    val TABLES: String =
        """
        create table scope_erasure (
            request_id      uuid primary key,
            firm_id         uuid not null,
            client_id       uuid,
            recorded_at     timestamptz not null,
            next_attempt_at timestamptz not null,
            attempts        integer not null default 0,
            last_error      text,
            deleted         jsonb not null default '{}',
            kept            jsonb not null default '[]',
            completed_at    timestamptz
        );
        create index scope_erasure_scope on scope_erasure (firm_id, client_id);
        create index scope_erasure_due on scope_erasure (next_attempt_at) where completed_at is null;

        create function refuse_erased_scope() returns trigger language plpgsql as ${"$"}${"$"}
        declare
            client uuid;
        begin
            if coalesce(current_setting('app.erasure', true), '') = 'on' then
                return new;
            end if;
            if tg_nargs > 0 then
                execute format('select (${"$"}1).%I::text::uuid', tg_argv[0]) using new into client;
            end if;
            perform pg_advisory_xact_lock_shared(hashtextextended('erasure:' || new.firm_id::text, 0));
            if exists (select 1 from scope_erasure e where e.firm_id = new.firm_id and (e.client_id is null or e.client_id = client)) then
                raise exception 'the firm or client group was deleted' using errcode = '${ErasedScope.SQL_STATE}';
            end if;
            return new;
        end ${"$"}${"$"};

        create function guard_erased_scope(guarded text, client_column text default null) returns void language plpgsql as ${"$"}${"$"}
        begin
            execute format('create trigger %I before insert or update on %I for each row execute function refuse_erased_scope(%s)',
                'refuse_erased_scope', guarded, coalesce(quote_literal(client_column), ''));
        end ${"$"}${"$"};
        """.trimIndent()
}
