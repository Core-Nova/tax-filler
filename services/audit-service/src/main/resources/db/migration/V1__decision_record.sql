-- PV09: the audit trail. One row per access decision (`audit.decision.v1`, contracts/events/audit.md): ids and codes
-- only, never a name, an identifier typed by a person or an amount.
--
-- Append-only. Rows form one hash chain per `day` (UTC day of receipt): `seq` counts from 1 within the day,
-- `prev_hash` is the previous row's `hash` (64 zeros for seq 1), `hash` = sha256(prev_hash || canonical JSON of the
-- record), computed by the service (HashChain). Inserting is the only change the application makes.
--
-- The local setup has one role per database, and it owns the database, so a REVOKE from it could be undone by it at
-- will. The guard is therefore the trigger below: it refuses UPDATE and TRUNCATE always, and DELETE unless the
-- retention function `purge_decision_records` set the transaction-local flag, and even then only for rows older
-- than the legal floor (1 January, five years before the current year). An environment with a separate
-- application role should additionally grant it SELECT and INSERT only.
create table decision_record (
    decision_id           uuid        primary key,
    schema_version        integer     not null,
    decided_at            timestamptz not null,
    service               text        not null,
    subject               text        not null,
    actor                 text,
    relationship          text,
    bundle                text,
    permission            text        not null,
    resource_type         text        not null,
    resource_id           text,
    result                text        not null check (result in ('allow', 'deny')),
    reason                text,
    needs_second_approver boolean     not null,
    request_id            text,
    trace_id              text,
    received_at           timestamptz not null,
    day                   date        not null,
    seq                   bigint      not null check (seq > 0),
    prev_hash             char(64)    not null,
    hash                  char(64)    not null,
    unique (day, seq)
);

-- "Who saw my data": a person's records written by someone else, newest first.
create index decision_record_subject_others
    on decision_record (subject, decided_at desc, decision_id desc)
    where actor is not null;

create function decision_record_refuse_change() returns trigger
    language plpgsql as
$$
begin
    if tg_op = 'DELETE'
        and current_setting('taxfiller.audit_purge', true) = 'on'
        and old.day < make_date(extract(year from current_date)::int - 5, 1, 1) then
        return old;
    end if;
    raise exception 'decision_record is append-only (% refused)', tg_op using errcode = 'insufficient_privilege';
end;
$$;

create trigger decision_record_append_only
    before update or delete on decision_record
    for each row execute function decision_record_refuse_change();

create trigger decision_record_no_truncate
    before truncate on decision_record
    for each statement execute function decision_record_refuse_change();

-- The one way rows leave: records of days before `cutoff`, which may not be later than the legal floor.
create function purge_decision_records(cutoff date) returns bigint
    language plpgsql
    security definer
    set search_path = ${flyway:defaultSchema}, pg_temp
as
$$
declare
    removed bigint;
begin
    if cutoff > make_date(extract(year from current_date)::int - 5, 1, 1) then
        raise exception 'cutoff % is inside the retention period', cutoff using errcode = 'insufficient_privilege';
    end if;
    perform set_config('taxfiller.audit_purge', 'on', true);
    delete from decision_record where day < cutoff;
    get diagnostics removed = row_count;
    perform set_config('taxfiller.audit_purge', 'off', true);
    return removed;
end;
$$;

-- Accounts deleted by their owner (`user.deleted`). Their records stay for the legal period; the subject id is an
-- opaque UUID whose link to a person is erased in identity-service. This list only says which subjects are gone.
create table erased_subject (
    user_id   text        primary key,
    erased_at timestamptz not null
);
