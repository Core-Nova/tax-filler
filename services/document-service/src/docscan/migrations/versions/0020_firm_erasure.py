"""The deletion of a whole firm and of one client group (V48, ADR 0007).

``scope_erasure`` and the trigger are those of libs/records ``ErasureSchema.TABLES``: the work
list and mark that stays (ids, times and counts), and the refusal (SQLSTATE ``TFERA``) to write a
row of a deleted firm or client group, so a late event or request cannot bring anything back.

Expand only: a new table and triggers that let everything pass until a deletion is recorded.

Revision ID: 0020
Revises: 0019
"""

from alembic import op

revision = "0020"
down_revision = "0019"
branch_labels = None
depends_on = None

TABLES = """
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

create function refuse_erased_scope() returns trigger language plpgsql as $$
declare
    client uuid;
begin
    if coalesce(current_setting('app.erasure', true), '') = 'on' then
        return new;
    end if;
    if tg_nargs > 0 then
        execute format('select ($1).%I::text::uuid', tg_argv[0]) using new into client;
    end if;
    perform pg_advisory_xact_lock_shared(hashtextextended('erasure:' || new.firm_id::text, 0));
    if exists (select 1 from scope_erasure e where e.firm_id = new.firm_id
                and (e.client_id is null or e.client_id = client)) then
        raise exception 'the firm or client group was deleted' using errcode = 'TFERA';
    end if;
    return new;
end $$;

create function guard_erased_scope(guarded text, client_column text default null) returns void
    language plpgsql as $$
begin
    execute format(
        'create trigger %I before insert or update on %I for each row '
        'execute function refuse_erased_scope(%s)',
        'refuse_erased_scope', guarded, coalesce(quote_literal(client_column), ''));
end $$;
"""

# rows of a firm; with client_id where a row belongs to a client group
GUARDED = {
    "firm_file_version": None,
    "bank_statement": None,
    "record_activity": None,
    "idempotency_key": None,
    "client_access": "client_id",
    "member_status": None,
    "portal_access": "client_id",
    "projection_time": None,
    "sort_example": None,
    "sort_keyword": None,
    "file_visit": "client_id",
    "entity_retention": "client_id",
    "entity_erasure": "client_id",
    "account_mapping": "client_id",
    "account_mapping_row": "client_id",
    "journal_import": "client_id",
    "journal_import_line": None,
}
# new rows only: a held file of a deleted firm is still released and deleted, and an export that was
# being built when the deletion was recorded still ends, so that its archive can be deleted
GUARDED_INSERTS = {
    "firm_file": "client_id",
    "firm_export": None,
    "firm_export_client": "client_id",
}


def upgrade() -> None:
    op.execute(TABLES)
    for table, client in GUARDED.items():
        argument = f", '{client}'" if client else ""
        op.execute(f"select guard_erased_scope('{table}'{argument})")
    for table, client in GUARDED_INSERTS.items():
        argument = f"'{client}'" if client else ""
        op.execute(
            f"""create trigger refuse_erased_scope before insert on {table}
                  for each row execute function refuse_erased_scope({argument})"""
        )


def downgrade() -> None:
    # contract: downgrade only; what was deleted stays deleted, and late events are taken again
    for table in (*GUARDED, *GUARDED_INSERTS):
        op.execute(f"drop trigger if exists refuse_erased_scope on {table}")
    op.execute("drop function if exists guard_erased_scope(text, text)")
    op.execute("drop function if exists refuse_erased_scope()")
    op.execute("drop table if exists scope_erasure")
