-- A prepared return: an immutable snapshot of what filing-service and tax-engine reported for one
-- version of a case. Rows are inserted once and never changed or removed (the trigger enforces it).
create table preparation (
    id                uuid primary key,
    case_id           uuid not null,
    case_version      integer not null,
    tax_year          integer not null,
    currency          text not null check (currency in ('BGN', 'EUR')),
    rule_pack_version text not null,
    taxpayer_sub      uuid not null,
    prepared_by       uuid not null,
    idempotency_key   text,
    snapshot          jsonb not null,
    snapshot_sha256   char(64) not null,
    created_at        timestamptz not null,
    unique (case_id, case_version)
);

create unique index preparation_idempotency on preparation (taxpayer_sub, idempotency_key)
    where idempotency_key is not null;
create index preparation_case on preparation (case_id, created_at desc);

create function preparation_immutable() returns trigger as $$
begin
    raise exception 'preparation rows are immutable' using errcode = 'restrict_violation';
end;
$$ language plpgsql;

create trigger preparation_no_update_delete
    before update or delete on preparation
    for each row execute function preparation_immutable();

create trigger preparation_no_truncate
    before truncate on preparation
    for each statement execute function preparation_immutable();
